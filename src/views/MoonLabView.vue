<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { WORLDS } from '@/config/worlds';
import { LUNAR_LAB_PATH, LUNAR_LABS, lunarLabHashPath } from '@/data/lunarLabs';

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
      <RouterLink class="enter-lab-cta" :to="LUNAR_LAB_PATH">
        <span>Enter Lab</span>
        <span class="cta-arrow" aria-hidden="true">→</span>
      </RouterLink>
      <span class="cover-hint">Click a crater beacon or drag Moon</span>
    </div>

    <ul class="mobile-stations" aria-label="Lunar crater stations">
      <li v-for="lab in LUNAR_LABS" :key="lab.id">
        <RouterLink :to="lunarLabHashPath(lab.id)" class="mobile-station-link">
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

.enter-lab-cta {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 0 22px;
  border-radius: 999px;
  border: 1px solid rgba(217, 228, 242, 0.34);
  background: linear-gradient(155deg, rgba(217, 228, 242, 0.14), rgba(14, 21, 35, 0.58));
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: #f1f6ff;
  font: 400 15px/1 var(--font-ui);
  letter-spacing: 0.04em;
  text-decoration: none;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.22),
    0 8px 24px rgba(2, 6, 14, 0.42);
  transition: border-color 200ms ease, background-color 200ms ease, transform 200ms ease, box-shadow 200ms ease;
}

.enter-lab-cta:hover,
.enter-lab-cta:focus-visible {
  border-color: rgba(217, 228, 242, 0.72);
  background: linear-gradient(155deg, rgba(217, 228, 242, 0.22), rgba(20, 30, 48, 0.7));
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.34),
    0 0 22px rgba(217, 228, 242, 0.2),
    0 10px 26px rgba(2, 6, 14, 0.52);
  transform: translateY(-1px);
}

.cta-arrow {
  transition: transform 200ms ease;
}

.enter-lab-cta:hover .cta-arrow {
  transform: translateX(3px);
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
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: baseline;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid rgba(217, 228, 242, 0.16);
  background: rgba(11, 17, 28, 0.62);
  text-decoration: none;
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
  color: var(--text-subtle);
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

  .mobile-station-link {
    padding: 7px 11px;
  }
}
</style>
