<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import type { MarsProject, MarsTopologyNode } from '@/data/marsProjects';

const props = defineProps<{ project: MarsProject; animate: boolean }>();
const hovered = ref<string | null>(null);
const focused = ref<string | null>(null);
const pinned = ref<string | null>(null);
const showPreview = ref(false);
const compactQuery = window.matchMedia('(max-width: 600px)');
const compact = ref(compactQuery.matches);
const activeNode = computed(() => (compact.value ? pinned.value : (hovered.value ?? focused.value ?? pinned.value)));
const footerDescription = computed(
  () =>
    (!compact.value
      ? props.project.topology.nodes.find((node) => node.id === activeNode.value)?.desc
      : undefined) ?? props.project.topology.summary,
);

const compactWidth = 320;
const noteGap = 8;
const noteDuration = 220;
const graph = ref<SVGSVGElement | null>(null);
const noteId = useId();
const arrowId = useId();
const arrowAsyncId = useId();
const noteSlots = ref<{ id: string; amount: number; height: number }[]>([]);
const noteElements = new Map<string, HTMLElement>();
let noteFrame = 0;

watch(
  () => props.project.id,
  () => {
    hovered.value = null;
    focused.value = null;
    pinned.value = null;
    showPreview.value = false;
    noteSlots.value = [];
  },
);

const positions = computed(() =>
  compact.value
    ? props.project.topology.nodes.map((node) => ({ ...node, x: node.mobile[0], y: node.mobile[1] }))
    : props.project.topology.nodes,
);
const nodeWidth = computed(() => (compact.value ? 138 : 116));
const nodeHeight = computed(() => (compact.value ? 62 : 56));
const expandedNote = computed(() => (compact.value && !showPreview.value ? pinned.value : null));

function noteWidth(x: number) {
  return Math.min(212, 2 * Math.min(x, compactWidth - x) - 16);
}

// Each frame uses the same reserved space for the note, the node positions, and the edges.
const nodes = computed(() => {
  const slots = new Map(noteSlots.value.map((slot) => [slot.id, slot]));
  const rows = positions.value.map((node) => {
    const slot = compact.value ? slots.get(node.id) : undefined;
    const amount = slot?.amount ?? 0;
    return { node, amount, space: (slot ? slot.height + noteGap : 0) * amount };
  });

  return rows.map(({ node, amount, space }) => {
    const y = rows.reduce((offset, row) => (row.node.y < node.y ? offset + row.space : offset), node.y);
    return {
      ...node,
      y,
      amount,
      space,
      routeY: y + space / 2,
      routeWidth: nodeWidth.value + (noteWidth(node.x) - nodeWidth.value) * amount,
      routeHeight: nodeHeight.value + space,
    };
  });
});

const graphHeight = computed(() => Math.max(...nodes.value.map((node) => node.routeY + node.routeHeight / 2)) + 20);
const viewBox = computed(() => (compact.value ? `0 0 ${compactWidth} ${graphHeight.value}` : '0 8 440 240'));

const displayedNotes = computed(() =>
  nodes.value.flatMap((node) => {
    if (!compact.value || !noteSlots.value.some((slot) => slot.id === node.id)) return [];
    const width = noteWidth(node.x);
    return [
      {
        id: node.id,
        desc: node.desc,
        style: {
          left: `${(100 * (node.x - width / 2)) / compactWidth}%`,
          top: `${(100 * (node.y + nodeHeight.value / 2)) / graphHeight.value}%`,
          width: `${(100 * width) / compactWidth}%`,
          height: `${(100 * node.space) / graphHeight.value}%`,
          paddingTop: `${(100 * noteGap) / compactWidth}%`,
          opacity: Math.min(1, node.amount * 1.5),
        },
      },
    ];
  }),
);

function measureNote(id: string, element: HTMLElement) {
  const slot = noteSlots.value.find((item) => item.id === id);
  const width = graph.value?.clientWidth;
  if (slot && width) slot.height = Math.ceil((element.offsetHeight * compactWidth) / width);
}

const noteObserver = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const element = target as HTMLElement;
    if (element.dataset.noteFor) measureNote(element.dataset.noteFor, element);
  }
});

function bindNote(id: string, element: unknown) {
  const previous = noteElements.get(id);
  if (previous === element) return;
  if (previous) noteObserver.unobserve(previous);
  if (element instanceof HTMLElement) {
    noteElements.set(id, element);
    measureNote(id, element);
    noteObserver.observe(element);
  } else {
    noteElements.delete(id);
  }
}

watch([expandedNote, () => props.animate], ([target, animated]) => {
  cancelAnimationFrame(noteFrame);
  if (target && !noteSlots.value.some((slot) => slot.id === target)) {
    noteSlots.value.push({ id: target, amount: 0, height: 0 });
  }

  const start = noteSlots.value.map((slot) => ({ slot, from: slot.amount, to: Number(slot.id === target) }));
  function finish() {
    const remaining = noteSlots.value.find((slot) => slot.id === target);
    if (remaining) remaining.amount = 1;
    noteSlots.value = remaining ? [remaining] : [];
    if (target)
      void nextTick(() => {
        if (expandedNote.value !== target) return;
        noteElements.get(target)?.parentElement?.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: animated ? 'smooth' : 'instant',
        });
      });
  }

  if (!animated || !compact.value || start.every(({ from, to }) => from === to)) {
    finish();
    return;
  }

  let started: number | undefined;
  function tick(now: number) {
    started ??= now;
    const progress = Math.min(1, (now - started) / noteDuration);
    const eased = 1 - (1 - progress) ** 3;
    for (const { slot, from, to } of start) slot.amount = from + (to - from) * eased;
    if (progress < 1) noteFrame = requestAnimationFrame(tick);
    else finish();
  }
  noteFrame = requestAnimationFrame(tick);
});

function updateLayout(event: MediaQueryListEvent) {
  compact.value = event.matches;
}

onMounted(() => compactQuery.addEventListener('change', updateLayout));
onBeforeUnmount(() => {
  compactQuery.removeEventListener('change', updateLayout);
  cancelAnimationFrame(noteFrame);
  noteObserver.disconnect();
});

const edges = computed(() => {
  const { edges } = props.project.topology;
  const byId = new Map(nodes.value.map((node) => [node.id, node]));
  const pairSpacing = compact.value ? 10 : 7;
  const startGap = compact.value ? 3 : 2;
  const endGap = compact.value ? 8 : 6;
  return edges.flatMap((edge) => {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to || from === to) return [];

    const dx = to.x - from.x;
    const dy = to.routeY - from.routeY;
    const length = Math.hypot(dx, dy);
    const ux = dx / length;
    const uy = dy / length;
    const fromInset = Math.min(from.routeWidth / 2 / Math.abs(ux), from.routeHeight / 2 / Math.abs(uy)) + startGap;
    const toInset = Math.min(to.routeWidth / 2 / Math.abs(ux), to.routeHeight / 2 / Math.abs(uy)) + endGap;
    const paired = edges.some((other) => other.from === edge.to && other.to === edge.from);
    const offsetX = paired ? -uy * pairSpacing : 0;
    const offsetY = paired ? ux * pairSpacing : 0;
    const d = `M ${from.x + ux * fromInset + offsetX} ${from.routeY + uy * fromInset + offsetY} L ${to.x - ux * toInset + offsetX} ${to.routeY - uy * toInset + offsetY}`;
    return [{ ...edge, d, id: `${edge.from}-${edge.to}` }];
  });
});

const hasAsync = computed(() => edges.value.some((edge) => edge.kind === 'async'));

const telemetryEntries = computed(() =>
  props.project.telemetry.map((raw) => {
    const match = raw.match(/^(\[[^\]]+\])\s*(.*)$/);
    return match ? { tag: match[1]!, body: match[2]! } : { tag: '[SYS]', body: raw };
  }),
);

function iconPaths(kind: MarsTopologyNode['icon']): readonly string[] {
  switch (kind) {
    case 'desktop':
      return ['M -7 -5 H 7 V 4 H -7 Z', 'M -3 4 V 7 M 3 4 V 7 M -5 7 H 5'];
    case 'server':
      return ['M -7 -6 H 7 V -1 H -7 Z', 'M -7 1 H 7 V 6 H -7 Z', 'M -4 -3.5 H -2 M 2 -3.5 H 4 M -4 3.5 H -2'];
    case 'queue':
      return ['M -6 -4 C -6 -6.5 6 -6.5 6 -4 V 4 C 6 6.5 -6 6.5 -6 4 Z', 'M -6 -4 C -6 -1.5 6 -1.5 6 -4', 'M -6 0 C -6 2.5 6 2.5 6 0'];
    case 'router':
      return ['M -2 -6 H 2 V -2 H -2 Z', 'M -7 2 H -3 V 6 H -7 Z', 'M 3 2 H 7 V 6 H 3 Z', 'M 0 -2 V 0 M -5 0 H 5 M -5 0 V 2 M 5 0 V 2'];
    case 'send':
      return ['M -7 0 L 7 -6 L 2 6 L -1 1 Z', 'M -1 1 L 7 -6'];
    case 'gateway':
      return ['M -7 0 H 7', 'M 0 -6 V 6', 'M -4 -4 H 4 V 4 H -4 Z'];
    case 'cpu':
      return ['M -4 -4 H 4 V 4 H -4 Z', 'M -2 -7 V -4 M 2 -7 V -4 M -2 4 V 7 M 2 4 V 7 M -7 -2 H -4 M -7 2 H -4 M 4 -2 H 7 M 4 2 H 7'];
    case 'cache':
      return ['M -6 -5 H 6 V -1 H -6 Z', 'M -6 1 H 6 V 5 H -6 Z', 'M 0 -5 V 5'];
    case 'ledger':
      return ['M -6 -6 H 6 V 6 H -6 Z', 'M -3 -2 H 3 M -3 1 H 3 M -3 4 H 1'];
    case 'doc':
      return ['M -5 -6 H 2 L 6 -2 V 6 H -5 Z', 'M 2 -6 V -2 H 6', 'M -2 0 H 3 M -2 3 H 2'];
    case 'graph':
      return ['M -6 -4 A 2 2 0 1 0 -2 -4 A 2 2 0 1 0 -6 -4', 'M 2 -4 A 2 2 0 1 0 6 -4 A 2 2 0 1 0 2 -4', 'M -2 4 A 2 2 0 1 0 2 4 A 2 2 0 1 0 -2 4', 'M -2 -4 H 2 M -3 -2 L -1 2 M 3 -2 L 1 2'];
    case 'shield':
      return ['M 0 -7 L 6 -4 V 1 C 6 4.5 3 6.5 0 7 C -3 6.5 -6 4.5 -6 1 V -4 Z', 'M -2.5 0 L -0.5 2 L 3 -2'];
  }
}

const probeIndex = computed(() => nodes.value.findIndex(node => node.id === activeNode.value));

function stepProbe(direction: number) {
  if (showPreview.value) return;
  const count = nodes.value.length;
  const index = probeIndex.value < 0 ? (direction > 0 ? 0 : count - 1)
    : (probeIndex.value + direction + count) % count;
  const node = nodes.value[index];
  if (!node) return;
  hovered.value = null;
  pinned.value = node.id;
  const target = graph.value?.querySelectorAll<SVGGElement>('.topology-node')[index];
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'nearest' });
}

defineExpose({ stepProbe });

function pinNode(id: string) {
  pinned.value = pinned.value === id ? null : id;
}
</script>

<template>
  <aside class="project-visual" :class="`is-signal-${project.signalKind}`" aria-label="系统拓扑与组件说明">
    <section class="topology-scope" :class="{ 'is-drawing': animate, 'is-compact': compact }">
      <div class="topology-header">
        <div class="topology-title-wrap">
          <svg class="scope-glyph" width="16" height="12" viewBox="0 0 16 12" fill="none" stroke="currentColor" aria-hidden="true">
            <circle cx="8" cy="6" r="1.5" fill="currentColor" stroke="none" />
            <path d="M 4.8 3.2 A 4 4 0 0 0 4.8 8.8 M 11.2 3.2 A 4 4 0 0 1 11.2 8.8" stroke-width="1.2" />
            <path d="M 2.4 1.6 A 6.4 6.4 0 0 0 2.4 10.4 M 13.6 1.6 A 6.4 6.4 0 0 1 13.6 10.4" stroke-width="1.1" opacity="0.65" />
          </svg>
          <h3>{{ showPreview ? 'PROJECT PREVIEW' : 'SYSTEM TOPOLOGY' }}</h3>
        </div>
        <div class="topology-meta-right">
          <div v-if="!showPreview" class="flow-legend" aria-label="图例">
            <span><i />主链路</span>
            <span v-if="hasAsync" class="async"><i />异步支路</span>
          </div>
          <div v-if="project.previewImage" class="topology-modes" role="group" aria-label="项目视图">
            <button type="button" :aria-pressed="!showPreview" @click="showPreview = false">Topology</button>
            <button type="button" :aria-pressed="showPreview" @click="showPreview = true">Preview</button>
          </div>
        </div>
      </div>

      <img v-if="showPreview && project.previewImage" class="project-preview" :src="project.previewImage" :alt="`${project.name} 项目预览`" />
      <template v-else>
        <div class="topology-diagram">
          <span class="scope-cross is-tl" aria-hidden="true">+</span>
          <span class="scope-cross is-tr" aria-hidden="true">+</span>
          <span class="scope-cross is-bl" aria-hidden="true">+</span>
          <span class="scope-cross is-br" aria-hidden="true">+</span>

          <svg ref="graph" class="topology-graph" :viewBox="viewBox" role="group" :aria-label="`${project.name} 架构示意，可聚焦节点阅读职责`">
            <defs>
              <marker :id="arrowId" :markerWidth="compact ? 7 : 5.5" :markerHeight="compact ? 7 : 5.5" :markerUnits="compact ? 'userSpaceOnUse' : 'strokeWidth'" refX="4.2" refY="2.5" orient="auto" viewBox="0 0 5 5">
                <path d="M 0 0.5 L 4.8 2.5 L 0 4.5 Z" class="edge-arrow-fill" />
              </marker>
              <marker :id="arrowAsyncId" :markerWidth="compact ? 7 : 5.5" :markerHeight="compact ? 7 : 5.5" :markerUnits="compact ? 'userSpaceOnUse' : 'strokeWidth'" refX="4.2" refY="2.5" orient="auto" viewBox="0 0 5 5">
                <path d="M 0 0.5 L 4.8 2.5 L 0 4.5 Z" class="edge-arrow-async" />
              </marker>
            </defs>
            <g v-for="(edge, index) in edges" :key="edge.id" aria-hidden="true">
              <path
                class="topology-edge"
                :class="[
                  edge.kind,
                  {
                    'is-active': activeNode === edge.from || activeNode === edge.to,
                    'is-evidence-default':
                      !activeNode &&
                      project.signalKind === 'trace' &&
                      (edge.from === 'tools' || edge.to === 'result'),
                  },
                ]"
                :style="{ '--draw-delay': `${index * 12}ms` }"
                :data-edge="edge.id"
                :d="edge.d"
                :pathLength="edge.kind === 'async' ? undefined : 1"
                :marker-end="`url(#${edge.kind === 'async' ? arrowAsyncId : arrowId})`"
              />
              <circle v-if="animate" class="topology-packet" :class="edge.kind" :r="project.signalKind === 'wave' ? 2.8 : 2.4">
                <animateMotion :path="edge.d" :begin="`${0.28 + index * 0.09}s`" :dur="edge.kind === 'async' ? '2.1s' : (project.signalKind === 'wave' ? '1.35s' : '1.75s')" repeatCount="indefinite" />
              </circle>
            </g>
            <g
              v-for="(node, index) in nodes"
              :key="node.id"
              class="topology-node"
              :class="{ 'is-active': activeNode === node.id }"
              :style="{ '--node-delay': `${index * 32 + 90}ms` }"
              :data-node="node.id"
              :transform="`translate(${node.x} ${node.y})`"
              role="button"
              tabindex="0"
              :aria-label="`${node.label}，${node.desc}`"
              :aria-pressed="compact ? undefined : pinned === node.id"
              :aria-expanded="compact ? pinned === node.id : undefined"
              :aria-controls="expandedNote === node.id ? `${noteId}-${node.id}` : undefined"
              @pointerenter="hovered = $event.pointerType === 'touch' ? null : node.id"
              @pointerleave="hovered = null"
              @focus="focused = node.id; hovered = null"
              @blur="focused = null"
              @click="pinNode(node.id)"
              @keydown.enter.prevent="pinNode(node.id)"
              @keydown.space.prevent="pinNode(node.id)"
            >
              <rect class="node-surface" :x="-nodeWidth / 2" :y="-nodeHeight / 2" :width="nodeWidth" :height="nodeHeight" rx="2" />
              <g class="node-icon" :transform="`translate(0 ${compact ? -14 : -11})`" fill="none" stroke-width="1.25" stroke-linecap="square" stroke-linejoin="miter">
                <path v-for="(p, idx) in iconPaths(node.icon)" :key="idx" :d="p" />
              </g>
              <text class="node-label" :y="compact ? 8 : 8" text-anchor="middle">{{ node.label }}</text>
              <text class="node-sub" :y="compact ? 23 : 21" text-anchor="middle">{{ node.sub }}</text>
            </g>
          </svg>
          <div
            v-for="item in displayedNotes"
            :key="item.id"
            class="node-note-space"
            :style="item.style"
            :aria-hidden="item.id !== expandedNote"
          >
            <p :id="`${noteId}-${item.id}`" :ref="(element) => bindNote(item.id, element)" :data-note-for="item.id" class="node-note">
              {{ item.desc }}
            </p>
          </div>
        </div>

        <p class="topology-description" aria-live="polite">
          <span v-if="!compact && probeIndex >= 0" class="probe-label" :key="activeNode ?? undefined">PROBE {{ probeIndex + 1 }}/{{ nodes.length }}</span>
          {{ footerDescription }}
        </p>
      </template>
    </section>

    <ul class="topology-telemetry" aria-label="组件职责速览">
      <li v-for="(entry, idx) in telemetryEntries" :key="entry.tag + entry.body">
        <span class="telemetry-tag">{{ entry.tag }}</span>
        <span class="telemetry-body">
          {{ entry.body }}<span v-if="idx === telemetryEntries.length - 1" class="crt-cursor" aria-hidden="true" />
        </span>
      </li>
    </ul>
  </aside>
</template>

<style scoped>
.project-visual {
  --scope-accent: var(--crt-accent, #ffb266);
  --scope-async: color-mix(in srgb, var(--scope-accent) 62%, #fff3df);
  position: relative;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  isolation: isolate;
}

/* Soft feather-masked blur behind topology & telemetry text (right: 0 avoids scrollWidth inflation; early fade kills box edge) */
.project-visual::before {
  content: '';
  position: absolute;
  inset: -6px 0 -8px -8px;
  z-index: -1;
  background: radial-gradient(
    ellipse 88% 86% at 50% 52%,
    rgba(8, 7, 10, 0.46) 0%,
    rgba(8, 7, 10, 0.22) 56%,
    transparent 90%
  );
  -webkit-backdrop-filter: blur(5.5px);
  backdrop-filter: blur(5.5px);
  -webkit-mask-image: radial-gradient(ellipse 88% 86% at 50% 52%, #000 40%, rgba(0, 0, 0, 0.42) 68%, transparent 90%);
  mask-image: radial-gradient(ellipse 88% 86% at 50% 52%, #000 40%, rgba(0, 0, 0, 0.42) 68%, transparent 90%);
  pointer-events: none;
}

/* Per-channel visual differentiation: async billing branch (relay) & evidence chain highlight (trace) */
.is-signal-relay .topology-edge.async {
  stroke: #ffe999;
  stroke-dasharray: 5 3;
  opacity: 0.9;
}

.is-signal-trace .topology-edge.is-evidence-default {
  opacity: 0.96;
  stroke-width: 1.95;
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--scope-accent) 55%, transparent));
}

.is-signal-trace .topology-node[data-node='result'] .node-surface {
  stroke: color-mix(in srgb, var(--scope-accent) 95%, #fff);
  filter: drop-shadow(0 0 5px color-mix(in srgb, var(--scope-accent) 32%, transparent));
}

.topology-scope {
  position: relative;
}

.topology-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px 12px;
  padding-bottom: 8px;
}

.topology-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--scope-accent);
}

.scope-glyph {
  flex-shrink: 0;
  opacity: 0.9;
}

.topology-header h3 {
  margin: 0;
  font-family: var(--crt-pixel-font, 'Zpix', var(--mono));
  font-size: 12px;
  line-height: 1.3;
  font-weight: 400;
  font-size-adjust: from-font;
  letter-spacing: 0.1em;
  color: color-mix(in srgb, var(--scope-accent) 88%, #fff);
  -webkit-font-smoothing: none;
}

.topology-meta-right {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.topology-modes {
  display: flex;
  gap: 4px;
}

.topology-modes button {
  padding: 2px 6px;
  border: 1px solid transparent;
  background: transparent;
  color: color-mix(in srgb, var(--scope-accent) 70%, #d8cfc6);
  font-family: var(--crt-pixel-font, 'Zpix', var(--mono));
  font-size: 12px;
  line-height: 1.25;
  cursor: pointer;
}

.topology-modes button[aria-pressed='true'] {
  border-color: color-mix(in srgb, var(--scope-accent) 48%, transparent);
  color: var(--scope-accent);
}

.topology-diagram {
  position: relative;
  padding: 6px;
  background:
    linear-gradient(to right, color-mix(in srgb, var(--scope-accent) 9%, transparent) 1px, transparent 1px) 0 0 / 18px 18px,
    linear-gradient(to bottom, color-mix(in srgb, var(--scope-accent) 9%, transparent) 1px, transparent 1px) 0 0 / 18px 18px;
  border-radius: 6px;
}

.scope-cross {
  position: absolute;
  color: color-mix(in srgb, var(--scope-accent) 68%, #fff);
  font-family: var(--crt-pixel-font, 'Zpix', var(--mono));
  font-size: 12px;
  line-height: 1;
  pointer-events: none;
  user-select: none;
}

.scope-cross.is-tl { top: 2px; left: 4px; }
.scope-cross.is-tr { top: 2px; right: 4px; }
.scope-cross.is-bl { bottom: 2px; left: 4px; }
.scope-cross.is-br { bottom: 2px; right: 4px; }

.topology-graph,
.project-preview {
  display: block;
  width: 100%;
}

.project-preview {
  aspect-ratio: 440 / 240;
  object-fit: contain;
}

.is-compact .topology-diagram {
  max-width: 420px;
  margin-inline: auto;
  overflow-anchor: none;
}

.node-note-space {
  position: absolute;
  box-sizing: border-box;
  overflow: clip;
  pointer-events: none;
  scroll-margin-block: 10px;
}

.node-note {
  position: relative;
  margin: 0;
  padding: 7px 10px;
  border: 1px solid color-mix(in srgb, var(--scope-accent) 55%, transparent);
  border-radius: 5px;
  background: rgba(15, 11, 9, 0.92);
  color: #f0e6dc;
  font: 14px/1.45 var(--crt-body-font, system-ui, -apple-system, sans-serif);
  overflow-wrap: anywhere;
}

.node-note::before {
  content: '';
  position: absolute;
  bottom: 100%;
  left: calc(50% - 3px);
  width: 6px;
  height: 6px;
  border-top: inherit;
  border-left: inherit;
  background: inherit;
  transform: translateY(3px) rotate(45deg);
}

.edge-arrow-fill {
  fill: var(--scope-accent);
}

.edge-arrow-async {
  fill: var(--scope-async);
}

.topology-edge {
  fill: none;
  opacity: 0.72;
  stroke: var(--scope-accent);
  stroke-width: 1.35;
  transition: opacity 150ms ease, stroke-width 150ms ease;
}

.topology-edge.async {
  stroke: var(--scope-async);
  stroke-dasharray: 4 3;
}

.is-compact .topology-edge {
  opacity: 0.9;
  stroke-width: 1.65;
}

.topology-edge.is-active {
  opacity: 1;
  stroke-width: 2.3;
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--scope-accent) 70%, transparent));
}

.is-drawing .topology-edge:not(.async) {
  stroke-dasharray: 1;
  animation: draw-edge 240ms ease-out var(--draw-delay) both;
}

@keyframes draw-edge {
  from { stroke-dashoffset: 1; opacity: 0; }
  to { stroke-dashoffset: 0; }
}

.topology-packet {
  fill: color-mix(in srgb, var(--scope-accent) 65%, #fff);
  filter: drop-shadow(0 0 4px var(--scope-accent));
  animation: packet-on 140ms ease-out 280ms both;
}

.topology-packet.async {
  fill: #fff3dd;
  filter: drop-shadow(0 0 3px var(--scope-async));
}

@keyframes packet-on {
  from { opacity: 0; }
  to { opacity: 0.95; }
}

.topology-node {
  cursor: pointer;
  outline: none;
}

.node-surface {
  fill: rgba(13, 10, 9, 0.84);
  stroke: color-mix(in srgb, var(--scope-accent) 82%, transparent);
  stroke-width: 1.25;
  transition: stroke 100ms steps(2);
}

.node-icon {
  stroke: color-mix(in srgb, var(--scope-accent) 94%, #fff);
}

.node-label {
  fill: color-mix(in srgb, var(--scope-accent) 30%, #fff8f0);
  font-family: var(--crt-pixel-font, 'Zpix', var(--mono));
  font-size: 12px;
  font-weight: 400;
}

.node-sub {
  fill: color-mix(in srgb, var(--scope-accent) 52%, #e0d6cb);
  font-family: var(--crt-body-font, system-ui, -apple-system, sans-serif);
  font-size: 10.5px;
}

.is-compact .topology-node {
  touch-action: manipulation;
}

.is-compact .node-label {
  font-size: 12px;
}

.is-compact .node-sub {
  font-size: 11.5px;
}

.topology-node:is(.is-active, :focus-visible) .node-surface {
  fill: var(--scope-accent);
  stroke: color-mix(in srgb, var(--scope-accent) 96%, #fff);
  stroke-width: 1.85;
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--scope-accent) 52%, transparent));
}

.topology-node:is(.is-active, :focus-visible) text { fill: #15110d; }
.topology-node:is(.is-active, :focus-visible) .node-icon { stroke: #15110d; }
.probe-label {
  display: inline-block;
  background: var(--scope-accent);
  color: #15110d;
  padding: 1px 5px;
  font: 12px/1.3 var(--mono);
}

.is-drawing .topology-node {
  animation: node-on 135ms ease-out var(--node-delay) both;
}

@keyframes node-on {
  from { opacity: 0.2; }
  to { opacity: 1; }
}

.flow-legend {
  display: inline-flex;
  gap: 10px;
  color: color-mix(in srgb, var(--scope-accent) 62%, #d4cbc1);
  font-family: var(--crt-pixel-font, 'Zpix', var(--mono));
  font-size: 12px;
  line-height: 1.25;
}

.flow-legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.flow-legend i {
  width: 11px;
  height: 1.5px;
  background: var(--scope-accent);
}

.flow-legend .async i {
  background: repeating-linear-gradient(90deg, var(--scope-async) 0 4px, transparent 4px 7px);
}

.topology-description {
  min-height: 2lh;
  margin: 8px 0 0;
  color: rgba(242, 232, 222, 0.86);
  font: 13.5px/1.52 var(--crt-body-font, system-ui, -apple-system, sans-serif);
}

.topology-telemetry {
  display: grid;
  gap: 5px;
  margin: 2px 0 0;
  padding: 10px 0 0;
  list-style: none;
  border-top: 1px solid color-mix(in srgb, var(--scope-accent) 22%, transparent);
}

.topology-telemetry li {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  align-items: baseline;
  gap: 8px;
}

.telemetry-tag {
  color: var(--scope-accent);
  font-family: var(--crt-pixel-font, 'Zpix', var(--mono));
  font-size: 12px;
  line-height: 1.4;
  letter-spacing: 0.04em;
  -webkit-font-smoothing: none;
}

.telemetry-body {
  color: rgba(240, 229, 218, 0.88);
  font: 13.5px/1.48 var(--crt-body-font, system-ui, -apple-system, sans-serif);
}

.crt-cursor {
  display: inline-block;
  width: 7px;
  height: 12px;
  margin-left: 6px;
  vertical-align: -1px;
  background: var(--scope-accent);
  box-shadow: 0 0 6px color-mix(in srgb, var(--scope-accent) 55%, transparent);
}

@media (prefers-reduced-motion: no-preference) {
  .is-drawing .topology-edge.is-active {
    transition: stroke-width 125ms steps(2), opacity 125ms steps(2);
  }
  .is-drawing .topology-node.is-active .node-surface {
    animation: probe-latch 125ms steps(2);
  }
  .probe-label { animation: probe-latch 125ms steps(2); }
  @keyframes probe-latch { from { filter: brightness(1.65); } }
  .crt-cursor {
    animation: crt-blink 1.05s steps(2, start) infinite;
  }
}

@keyframes crt-blink {
  to { visibility: hidden; }
}

@media (max-width: 600px) {
  .topology-telemetry li {
    grid-template-columns: 86px minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .node-surface, .topology-edge { transition: none; }
  .is-drawing .topology-edge,
  .is-drawing .topology-node {
    animation: none;
  }

  .topology-packet {
    display: none;
  }
}
</style>
