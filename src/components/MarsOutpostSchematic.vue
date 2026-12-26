<script setup lang="ts">
import type { MarsTargetId } from '@/data/marsProjects';

defineProps<{ selected: MarsTargetId }>();
defineEmits<{ select: [id: MarsTargetId]; open: [id: MarsTargetId] }>();

// Isometric equipment diagram. Each local origin sits on its pad, at the cable termination.
const stations = [
  { id: 'pulseim', x: 85, y: 99, label: '01 DISH', title: 'PulseIM' },
  { id: 'shuttle', x: 355, y: 99, label: '↗ ORBIT', title: '返回火星轨道' },
  { id: 'terminal', x: 85, y: 263, label: '00 TERM', title: '项目目录' },
  { id: 'complianceagent', x: 355, y: 263, label: '03 LAB', title: 'ComplianceAgent' },
  { id: 'onegate', x: 220, y: 181, label: '02 RELAY', title: 'OneGate' },
] as const;
</script>

<template>
  <svg class="base-map" viewBox="0 0 440 320" role="group" aria-label="基地设备示意图，选择装置进入对应频道">
    <path class="reticle" d="M0 12V0H12 M428 0H440V12 M440 308V320H428 M12 320H0V308 M214 10H226M220 4V16 M214 310H226M220 304V316" />
    <g v-for="site in stations" :key="site.id">
      <g v-if="site.id !== 'onegate'" class="cable" :class="{ linked: site.id === 'terminal' || site.id === selected }">
        <path :d="`M220 181 L${site.x} ${site.y}`" />
        <path :d="`M220 186 L${site.x} ${site.y + 5}`" />
      </g>
    </g>
    <g
      v-for="site in stations"
      :key="site.id"
      class="device"
      :class="{ selected: selected === site.id }"
      :transform="`translate(${site.x} ${site.y})`"
      role="link"
      tabindex="0"
      :aria-label="site.title"
      @pointerenter="$event.pointerType !== 'touch' && $emit('select', site.id)"
      @focus="$emit('select', site.id)"
      @click="$emit('open', site.id)"
      @keydown.enter.prevent="$emit('open', site.id)"
    >
      <rect x="-53" y="-81" width="106" height="130" fill="transparent" stroke="none" />
      <path class="pad" d="M-44 0 0 -21 44 0V6L0 28 -44 6Z"/>
      <path d="M-44 0 0 22 44 0M0 22V28M-36 0 0 -17 36 0 0 17Z" />
      <g v-if="site.id === 'onegate'">
        <path d="M-16 0 -4 -56H4L16 0 0 9Z M0 9V-53 M-14 -10 0 -4 14 -10 M-10 -27 0 -22 10 -27 M-7 -42 0 -39 7 -42 M-4 -56 0 -53 4 -56 M0 -56V-70" />
        <path d="M-16 0 0 -4 10 -27 0 -39 -4 -56 M16 0 0 -4 -10 -27 0 -39 4 -56 M-14 -10 0 -22 7 -42 M14 -10 0 -22 -7 -42 M-9 -44H-13V-23H-9Z M9 -44H13V-23H9Z" />
        <circle cy="-71" r="2.7" fill="currentColor"/>
        <path class="signal" d="M-7 -76Q-12 -71 -7 -66 M7 -76Q12 -71 7 -66 M-12 -80Q-21 -71 -12 -62 M12 -80Q21 -71 12 -62"/>
      </g>
      <g v-else-if="site.id === 'pulseim'">
        <path class="shell" d="M-25 -7 0 -19 25 -7V0L0 12 -25 0Z M-25 -7 0 5 25 -7M0 5V12 M-8 -8 -3 -32H3L8 -8 0 -4Z"/>
        <g transform="translate(-4 -48) rotate(37)">
          <path class="shell" d="M-32 0Q0 53 32 0Z"/>
          <ellipse rx="32" ry="15" class="shell"/>
          <path d="M-32 0Q0 14 32 0M-15 -13Q-25 0 -15 13 M15 -13Q25 0 15 13 M0 15V-16L-27 8M0 -16 27 8M0 15V26"/>
          <circle cy="-17" r="2.5" fill="currentColor"/>
        </g>
      </g>
      <g v-else-if="site.id === 'terminal'">
        <path class="shell" d="M-23 -18 0 -29 23 -18V0L0 11 -23 0Z M-23 -18 0 -7 23 -18 M0 -7V11 M-23 -12 0 -1 23 -12"/>
        <path class="shell" d="M-22 -26 -16 -58 -8 -62 24 -46 18 -14 10 -10Z M-16 -58 16 -42 10 -10 M16 -42 24 -46"/>
        <path class="signal" d="M-17 -29 -13 -51 11 -39 7 -17Z M-11 -43 5 -35M-12 -39 0 -33M-13 -35 -4 -30"/>
      </g>
      <g v-else-if="site.id === 'complianceagent'">
        <path class="shell" d="M-29 -35 0 -49 29 -35V0L0 14 -29 0Z M-29 -35 0 -21 29 -35 M0 -21V14 M-29 -29 0 -15 29 -29 M6 11V-11L18 -17V5 M-15 -37a10 10 0 0 1 20 0Q-5 -31 -15 -37Z M14 -37V-57"/>
        <path class="signal" d="M-24 -22 -6 -13V0L-24 -9Z M-20 -16 -10 -11M-20 -13 -13 -10M22 -20 26 -22V-12L22 -10Z"/>
        <circle cx="14" cy="-58" r="2" fill="currentColor" />
      </g>
      <g v-else>
        <path class="shell" d="M-13 -17V-50Q-12 -65 0 -78Q12 -65 13 -50V-17Q0 -9 -13 -17Z M-13 -50Q0 -42 13 -50 M-13 -24Q0 -16 13 -24 M0 -78V-46 M-13 -33 -24 -16V-3L-13 -12Z M13 -33 24 -16V-3L13 -12Z M-6 -13 -9 0Q0 5 9 0L6 -13Z"/>
        <path d="M-9 -59Q0 -54 9 -59 M-5 -41H5V-32H-5Z"/>
      </g>
      <path class="brackets" d="M-50 -66V-78H-38M38 -78H50V-66M50 15V27H38M-38 27H-50V15" />
      <rect class="plate" x="-43" y="31" width="86" height="21" />
      <text y="46" text-anchor="middle">{{ site.label }}</text>
    </g>
  </svg>
</template>

<style scoped>
.base-map {
  display: block;
  width: 100%;
  height: 100%;
  color: var(--crt-accent);
  stroke: currentColor;
  stroke-linejoin: round;
  fill: none;
  background:
    linear-gradient(#ffbf6810 1px, transparent 1px) center / 16px 16px,
    linear-gradient(90deg, #ffbf6810 1px, transparent 1px) center / 16px 16px,
    radial-gradient(ellipse, #120e0abc, #100c0877);
  box-shadow: inset 0 0 0 1px #ffc46e40;
}
.reticle { opacity: .7; stroke-width: 2; }
.cable { opacity: .34; stroke-width: 1.4; }
.linked { opacity: 1; }
.linked path:first-child, .signal { color: #8de6ea; }
.device { color: #dfb680; cursor: pointer; outline: none; }
.pad, .shell { fill: #1d150e; }
.plate, text { stroke: none; }
text { fill: currentColor; font: 14px var(--mono); }
.brackets { opacity: 0; stroke-width: 2; }
.selected, .device:focus-visible { color: #ffc16e; }
.selected .plate { fill: currentColor; }
.selected text { fill: #1b1006; font-weight: bold; }
.selected .brackets, .device:focus-visible .brackets { opacity: 1; }
.device:focus-visible .brackets { stroke: #b4fbff; }
.selected > g, .linked { filter: drop-shadow(0 0 3px currentColor); }
@media (prefers-reduced-motion: no-preference) {
  .linked path:first-child { animation: trace 150ms steps(4); }
  @keyframes trace { from { opacity: .2; stroke-width: 4; } }
}
</style>
