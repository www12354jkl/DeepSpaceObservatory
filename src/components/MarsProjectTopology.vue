<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import type { MarsProject } from '@/data/marsProjects';

const props = defineProps<{ project: MarsProject; animate: boolean }>();
const hovered = ref<string | null>(null);
const focused = ref<string | null>(null);
const pinned = ref<string | null>(null);
const showPreview = ref(false);
const compactQuery = window.matchMedia('(max-width: 600px)');
const compact = ref(compactQuery.matches);
const activeNode = computed(() => compact.value ? pinned.value : (hovered.value ?? focused.value ?? pinned.value));
const footerDescription = computed(() => (!compact.value
  ? props.project.topology.nodes.find(node => node.id === activeNode.value)?.desc
  : undefined) ?? props.project.topology.summary);

const compactWidth = 320;
const noteGap = 8;
const noteDuration = 220;
const graph = ref<SVGSVGElement | null>(null);
const noteId = useId();
const noteSlots = ref<{ id: string; amount: number; height: number }[]>([]);
const noteElements = new Map<string, HTMLElement>();
let noteFrame = 0;

const positions = computed(() => compact.value
  ? props.project.topology.nodes.map(node => ({ ...node, x: node.mobile[0], y: node.mobile[1] }))
  : props.project.topology.nodes);
const nodeWidth = computed(() => compact.value ? 138 : 124);
const nodeHeight = computed(() => compact.value ? 58 : 46);
const expandedNote = computed(() => compact.value && !showPreview.value ? pinned.value : null);

function noteWidth(x: number) {
  return Math.min(212, 2 * Math.min(x, compactWidth - x) - 16);
}

// Each frame uses the same reserved space for the note, the node positions, and the edges.
const nodes = computed(() => {
  const slots = new Map(noteSlots.value.map(slot => [slot.id, slot]));
  const rows = positions.value.map(node => {
    const slot = compact.value ? slots.get(node.id) : undefined;
    const amount = slot?.amount ?? 0;
    return { node, amount, space: (slot ? slot.height + noteGap : 0) * amount };
  });

  return rows.map(({ node, amount, space }) => {
    const y = rows.reduce((offset, row) => row.node.y < node.y ? offset + row.space : offset, node.y);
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
const graphHeight = computed(() => Math.max(...nodes.value.map(node => node.routeY + node.routeHeight / 2)) + 18);
const viewBox = computed(() => compact.value ? `0 0 ${compactWidth} ${graphHeight.value}` : '0 14 440 228');

const displayedNotes = computed(() => nodes.value.flatMap(node => {
  if (!compact.value || !noteSlots.value.some(slot => slot.id === node.id)) return [];
  const width = noteWidth(node.x);
  return [{ id: node.id, desc: node.desc, style: {
    left: `${100 * (node.x - width / 2) / compactWidth}%`,
    top: `${100 * (node.y + nodeHeight.value / 2) / graphHeight.value}%`,
    width: `${100 * width / compactWidth}%`,
    height: `${100 * node.space / graphHeight.value}%`,
    paddingTop: `${100 * noteGap / compactWidth}%`,
    opacity: Math.min(1, node.amount * 1.5),
  } }];
}));

function measureNote(id: string, element: HTMLElement) {
  const slot = noteSlots.value.find(item => item.id === id);
  const width = graph.value?.clientWidth;
  if (slot && width) slot.height = Math.ceil(element.offsetHeight * compactWidth / width);
}

const noteObserver = new ResizeObserver(entries => {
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
  if (target && !noteSlots.value.some(slot => slot.id === target)) {
    noteSlots.value.push({ id: target, amount: 0, height: 0 });
  }

  const start = noteSlots.value.map(slot => ({ slot, from: slot.amount, to: Number(slot.id === target) }));
  function finish() {
    const remaining = noteSlots.value.find(slot => slot.id === target);
    if (remaining) remaining.amount = 1;
    noteSlots.value = remaining ? [remaining] : [];
    if (target) void nextTick(() => {
      if (expandedNote.value !== target) return;
      noteElements.get(target)?.parentElement?.scrollIntoView({
        block: 'nearest', inline: 'nearest', behavior: animated ? 'smooth' : 'instant',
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
  const byId = new Map(nodes.value.map(node => [node.id, node]));
  const pairSpacing = compact.value ? 10 : 7;
  const startGap = compact.value ? 3 : 1;
  const endGap = compact.value ? 7 : 4;
  return edges.flatMap(edge => {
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
    const paired = edges.some(other => other.from === edge.to && other.to === edge.from);
    const offsetX = paired ? -uy * pairSpacing : 0;
    const offsetY = paired ? ux * pairSpacing : 0;
    const d = `M ${from.x + ux * fromInset + offsetX} ${from.routeY + uy * fromInset + offsetY} L ${to.x - ux * toInset + offsetX} ${to.routeY - uy * toInset + offsetY}`;
    return [{ ...edge, d, id: `${edge.from}-${edge.to}` }];
  });
});

const hasAsync = computed(() => edges.value.some(edge => edge.kind === 'async'));

function pinNode(id: string) {
  pinned.value = pinned.value === id ? null : id;
}
</script>

<template>
  <aside class="project-visual" aria-label="系统拓扑与组件说明">
    <section class="topology-card" :class="{ 'is-drawing': animate, 'is-compact': compact }">
      <div class="topology-header">
        <h3>{{ showPreview ? 'PROJECT PREVIEW' : 'SYSTEM TOPOLOGY · LIVE FLOW' }}</h3>
        <div v-if="project.previewImage" class="topology-modes" role="group" aria-label="项目视图">
          <button type="button" :aria-pressed="!showPreview" @click="showPreview = false">Topology</button>
          <button type="button" :aria-pressed="showPreview" @click="showPreview = true">Preview</button>
        </div>
      </div>

      <img v-if="showPreview && project.previewImage" class="project-preview" :src="project.previewImage" :alt="`${project.name} 项目预览`" />
      <template v-else>
        <div class="topology-diagram">
          <svg ref="graph" class="topology-graph" :viewBox="viewBox" role="group" :aria-label="`${project.name} 架构示意，可聚焦节点阅读职责`">
            <defs>
              <marker id="mars-flow-arrow" :markerWidth="compact ? 8 : 5" :markerHeight="compact ? 8 : 5" :markerUnits="compact ? 'userSpaceOnUse' : 'strokeWidth'" refX="4" refY="2.5" orient="auto" viewBox="0 0 5 5">
                <path d="M 0 0 L 5 2.5 L 0 5 Z" :fill="compact ? '#d5e9eb' : '#a3c1cb'" />
              </marker>
            </defs>
            <g v-for="(edge, index) in edges" :key="edge.id" aria-hidden="true">
              <path
                class="topology-edge"
                :class="[edge.kind, { 'is-active': activeNode === edge.from || activeNode === edge.to }]"
                :style="{ '--draw-delay': `${index * 10}ms` }"
                :data-edge="edge.id"
                :d="edge.d"
                pathLength="1"
                marker-end="url(#mars-flow-arrow)"
              />
              <circle v-if="animate" class="topology-packet" :class="edge.kind" r="2.4">
                <animateMotion :path="edge.d" :begin="`${0.31 + index * 0.085}s`" :dur="edge.kind === 'async' ? '2.4s' : '1.6s'" repeatCount="indefinite" />
              </circle>
            </g>
            <g
              v-for="(node, index) in nodes"
              :key="node.id"
              class="topology-node"
              :class="{ 'is-active': activeNode === node.id }"
              :style="{ '--node-delay': `${index * 35 + 100}ms` }"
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
              <rect class="node-surface" :x="-nodeWidth / 2" :y="-nodeHeight / 2" :width="nodeWidth" :height="nodeHeight" rx="5" />
              <circle class="node-light" :cx="-nodeWidth / 2 + 8" :cy="compact ? -20 : -14" r="2" />
              <text class="node-label" :y="compact ? -3 : -2" text-anchor="middle">{{ node.label }}</text>
              <text class="node-sub" :y="compact ? 17 : 14" text-anchor="middle">{{ node.sub }}</text>
            </g>
          </svg>
          <div
            v-for="item in displayedNotes"
            :key="item.id"
            class="node-note-space"
            :style="item.style"
            :aria-hidden="item.id !== expandedNote"
          >
            <p :id="`${noteId}-${item.id}`" :ref="element => bindNote(item.id, element)" :data-note-for="item.id" class="node-note">
              {{ item.desc }}
            </p>
          </div>
        </div>
        <div class="topology-footer">
          <div class="flow-legend" aria-label="图例">
            <span><i />主链路</span>
            <span v-if="hasAsync" class="async"><i />异步支路</span>
          </div>
          <p class="topology-description" aria-live="polite">{{ footerDescription }}</p>
        </div>
      </template>
    </section>

    <ul class="topology-telemetry" aria-label="组件职责速览">
      <li v-for="entry in project.telemetry" :key="entry">{{ entry }}</li>
    </ul>
  </aside>
</template>

<style scoped>
.project-visual {
  --async-accent: #7ee8f2;
  min-width: 0;
}

.topology-card {
  overflow: hidden;
  border: 1px solid rgb(144 203 219 / 0.27);
  border-radius: 8px;
  background: linear-gradient(145deg, rgb(6 19 31 / 0.97), rgb(10 26 38 / 0.89));
  box-shadow: inset 0 1px 14px rgb(0 5 13 / 0.58);
}

.topology-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  padding: 12px 13px 9px;
  border-bottom: 1px solid rgb(157 212 224 / 0.12);
}

.topology-header h3 {
  margin: 0;
  font: 11px/1.3 var(--mono);
  letter-spacing: 0.07em;
  color: #b0d4df;
}

.topology-modes { display: flex; gap: 4px; }
.topology-modes button {
  padding: 3px 5px;
  border: 1px solid transparent;
  border-radius: 3px;
  background: transparent;
  color: #aac5cf;
  font: 10px/1.3 var(--mono);
  cursor: pointer;
}
.topology-modes button[aria-pressed='true'] {
  border-color: rgb(126 232 242 / 0.34);
  color: #ddfaff;
}

.topology-graph,
.project-preview {
  display: block;
  width: 100%;
  background: radial-gradient(circle, rgb(124 207 225 / 0.16) 0.7px, transparent 1px) 0 0 / 12px 12px;
}

.project-preview { aspect-ratio: 440 / 228; object-fit: contain; }

.is-compact .topology-diagram {
  position: relative;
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
  padding: 7px 9px;
  border: 1px solid color-mix(in srgb, var(--project-accent) 55%, #214356);
  border-radius: 5px;
  background: #102838;
  color: #e3f1f4;
  font: 13px/1.42 var(--font-article);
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

.topology-edge {
  fill: none;
  opacity: 0.73;
  stroke: var(--project-accent);
  stroke-width: 1.35;
}

.topology-edge.async { stroke: var(--async-accent); }
.is-compact .topology-edge { opacity: 0.9; stroke-width: 1.7; }
.topology-edge.is-active { opacity: 1; stroke-width: 2.6; }

.is-drawing .topology-edge {
  stroke-dasharray: 1;
  animation: draw-edge 235ms ease-out var(--draw-delay) both;
}

@keyframes draw-edge {
  from { stroke-dashoffset: 1; opacity: 0; }
  to { stroke-dashoffset: 0; }
}

.topology-packet {
  fill: var(--project-accent);
  filter: drop-shadow(0 0 3px var(--project-accent));
  animation: packet-on 140ms ease-out 310ms both;
}
.topology-packet.async { fill: var(--async-accent); filter: drop-shadow(0 0 3px var(--async-accent)); }
@keyframes packet-on { from { opacity: 0; } to { opacity: 0.9; } }

.topology-node { cursor: pointer; outline: none; }
.node-surface { fill: #112837; stroke: #3b5f72; stroke-width: 1; }
.node-light { fill: #5e8d96; }
.node-label { fill: #ebf4f4; font: 500 14px var(--font-ui); }
.node-sub { fill: #a1bec8; font: 11px var(--font-ui); }
.is-compact .topology-node { touch-action: manipulation; }
.is-compact .node-label { font-size: 16px; }
.is-compact .node-sub { fill: #b7d1d8; font-size: 13px; }

.topology-node:is(.is-active, :focus-visible) .node-surface {
  fill: #193547;
  stroke: var(--project-accent);
  stroke-width: 1.8;
}
.topology-node.is-active .node-light { fill: var(--project-accent); }
.is-drawing .topology-node { animation: node-on 135ms ease-out var(--node-delay) both; }
@keyframes node-on { from { opacity: 0.25; } to { opacity: 1; } }

.topology-footer {
  padding: 8px 13px 11px;
  border-top: 1px solid rgb(157 212 224 / 0.12);
}

.flow-legend {
  display: flex;
  gap: 10px;
  color: #a9c1c8;
  font: 10px/1.35 var(--mono);
}
.flow-legend span { display: inline-flex; align-items: center; gap: 4px; }
.flow-legend i { width: 10px; height: 1px; background: var(--project-accent); }
.flow-legend .async i { background: var(--async-accent); }

.topology-description {
  min-height: 2lh;
  margin: 4px 0 0;
  color: #d1e9eb;
  font: 12px/1.36 var(--font-article);
}

.is-compact .flow-legend { font-size: 12px; }
.is-compact .topology-description { font-size: 13px; }

.topology-telemetry {
  display: grid;
  gap: 4px;
  margin: 8px 0 0;
  padding: 8px 11px;
  list-style: none;
  border-left: 1px solid rgb(126 232 242 / 0.45);
  background: rgb(7 19 29 / 0.66);
  color: #acc4cc;
  font: 11px/1.35 var(--mono);
}
.topology-telemetry li::before {
  content: '';
  display: inline-block;
  width: 3px;
  height: 3px;
  margin: 0 7px 2px 0;
  border-radius: 50%;
  background: var(--project-accent);
  box-shadow: 0 0 4px var(--project-accent);
}

@media (prefers-reduced-motion: reduce) {
  .is-drawing .topology-edge,
  .is-drawing .topology-node { animation: none; }
  .topology-packet { display: none; }
}
</style>
