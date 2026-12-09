const github = String(import.meta.env.VITE_PROFILE_GITHUB_URL ?? '').trim();
const email = String(import.meta.env.VITE_PROFILE_EMAIL ?? '').trim();

export const profile = {
  intro: 'Between code and star charts, I keep a log of what I’m building, what I’ve read, and what I want to try next.',
  about: [
    'I built this observatory to bring my projects, Obsidian notes, and experiments in coding with AI onto the same star chart.',
    'I like turning abstract ideas into things I can see and try for myself. Sometimes it’s a flight path. Sometimes it’s a sliver of light slipping through the clouds.',
  ],
  now: [
    'Building Deep Space Observatory and refining how the planets and pages interact.',
    'Keeping technical notes in Obsidian and turning ideas into interactive prototypes.',
  ],
  instruments: [
    { group: 'Frontend & WebGL', tools: 'Vue · TypeScript · Three.js' },
    { group: 'Notes & AI', tools: 'Obsidian · Codex · Gemini' },
  ],
  trajectory: [
    { year: '2024', entry: 'Started a digital garden and a collection of technical notes' },
    { year: '2025', entry: 'Turned small projects into interactive experiments' },
    { year: '2026', entry: 'Built Deep Space Observatory' },
  ],
  satellites: [
    { name: 'Titania', signal: 'GitHub', href: /^https:\/\/github\.com\/[\w-]+\/?$/.test(github) ? github : null, hash: '#signals' },
    { name: 'Ariel', signal: 'Email', href: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? `mailto:${email}` : null, hash: '#signals' },
    { name: 'Miranda', signal: 'Colophon', href: null, hash: '#why-uranus' },
  ],
  colophon: 'Why Uranus? Because it quietly rolls at its own 97.77° angle.',
};
