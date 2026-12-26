<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { useLunarPhase } from '@/composables/useLunarPhase';
import { WORLDS } from '@/config/worlds';
import { LUNAR_LAB_PATH, LUNAR_LABS, lunarLabHashPath } from '@/data/lunarLabs';

const { moonLitPath } = useLunarPhase();

defineProps<{ detail?: boolean; slug?: string | null }>();
</script>

<template>
  <section v-if="!detail" class="luna-cover">
    <h1>{{ WORLDS.moon.heading }}</h1>
    <p class="subtitle">{{ WORLDS.moon.intro }}</p>
    <p class="cover-note">
      Three near-side crater stations for shader notes, orbital mechanics sketches, and live experiments.
    </p>

    <div class="cover-actions">
      <RouterLink class="enter-lab-cta optical-control destination-link" :to="LUNAR_LAB_PATH">
        <svg class="insignia" viewBox="-18 -18 36 36" aria-hidden="true">
          <g class="phase-sight">
            <circle r="14" stroke-dasharray="1 3" opacity=".6" />
            <path d="M-17 0h6m22 0h6M0 -17v6m0 22v6" />
            <circle cx="10" cy="-10" r="1.5" fill="currentColor" stroke="none" />
          </g>
          <g transform="scale(1.5) translate(-7 -7)">
            <circle cx="7" cy="7" r="5.6" stroke-width=".55" />
            <path v-if="moonLitPath" :d="moonLitPath" fill="currentColor" stroke="none" />
          </g>
        </svg>
        Enter Lab
        <span class="destination-tail" aria-hidden="true">
          <svg width="24" height="16" viewBox="0 0 24 16"><path d="M1 8h21m-6-5 6 5-6 5" /></svg>
        </span>
      </RouterLink>
      <span class="cover-hint">Click a crater beacon or drag Moon</span>
    </div>

    <ul class="mobile-stations" aria-label="Lunar crater stations">
      <li v-for="lab in LUNAR_LABS" :key="lab.id">
        <RouterLink :to="lunarLabHashPath(lab.id)" class="mobile-station-link optical-control">
          <span class="station-code">{{ lab.code }}</span>
          <span class="station-title">{{ lab.title }}</span>
          <span class="station-crater">{{ lab.craterName }}</span>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* ===== Cover View (/moon) ===== */
.luna-cover h1 {
  margin: 0;
  font: 400 clamp(44px, 5.6vw, 80px)/1.03 var(--font-display);
  letter-spacing: 0.015em;
  text-wrap: balance;
}

.luna-cover .subtitle {
  margin: 16px 0 10px;
  max-width: 34ch;
  font: italic 17px/1.62 var(--font-ui);
  color: #dce6f4;
}

.luna-cover .cover-note {
  margin: 0;
  max-width: 38ch;
  font: 400 15px/1.68 var(--font-ui);
  color: var(--text-muted);
}

.cover-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px 18px;
  margin-top: 26px;
}

@media (prefers-reduced-motion: no-preference) {
  .phase-sight, .destination-tail svg { transition: transform .55s cubic-bezier(.2,.8,.2,1); }
  .enter-lab-cta:is(:hover, :focus-visible) .phase-sight { transform: rotate(90deg); }
  .enter-lab-cta:is(:hover, :focus-visible) .destination-tail svg { transform: translateX(4px); }
}

.cover-hint {
  font: italic 13px/1.4 var(--font-ui);
  color: var(--text-subtle);
  letter-spacing: 0.025em;
}

.mobile-stations {
  display: none;
  list-style: none;
  margin: 18px 0 0;
  padding: 0;
  gap: 8px;
}

.mobile-station-link {
  --rim: #bbd8ff33;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 9px;
  min-height: 40px;
  padding: 6px 11px;
  white-space: normal;
  text-decoration: none;
  letter-spacing: 0;
  color: var(--text-primary);
}

.station-code {
  font: 11px/1 var(--mono);
  color: var(--accent);
  opacity: 0.85;
}

.station-title {
  font: 500 13.5px/1.3 var(--font-ui);
}

.station-crater {
  font: italic 11.5px/1.2 var(--font-ui);
  color: var(--text-muted);
}

@media (max-width: 760px) {
  .luna-cover .subtitle {
    margin: 10px 0 6px;
    font-size: 15.5px;
    line-height: 1.5;
  }

  .luna-cover .cover-note {
    display: none;
  }

  .cover-actions {
    margin-top: 14px;
  }

  .cover-hint {
    display: none;
  }

  .mobile-stations {
    display: grid;
    margin-top: 12px;
    gap: 6px;
  }
}

@media (max-width: 370px) {
  .mobile-station-link { grid-template-columns: auto 1fr; gap: 2px 12px; }
  .station-code { grid-row: span 2; }
  .station-crater { grid-column: 2; }
}
</style>
