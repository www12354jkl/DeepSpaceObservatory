const github = String(import.meta.env.VITE_PROFILE_GITHUB_URL ?? 'https://github.com/www12354jkl').trim();
const email = String(import.meta.env.VITE_PROFILE_EMAIL ?? 'cshizhuo233@gmail.com').trim();
const validGithub = /^https:\/\/github\.com\/[\w-]+\/?$/.test(github) ? github.replace(/\/$/, '') : null;
const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;

export const profile = {
  author: '浮士德',
  handle: 'www12354jkl',
  intro: 'Between code and star charts, I keep a log of what I’m building, what I’ve read, and what I want to try next.',
  chapters: [
    {
      name: 'Identity',
      mark: '97.77°',
      title: 'A Different Axis.',
      line: 'Not every world spins the same way.',
      body: 'I build small worlds with code, collect notes, and turn experiments into places you can explore.',
    },
    {
      name: 'Exploration',
      mark: 'II',
      title: 'Field Notes.',
      line: 'How do you make a page feel like a place?',
      body: 'Lately I’ve been studying the light on Saturn’s rings and the way a camera settles into orbit. Each experiment starts as a note in Obsidian.',
    },
    {
      name: 'Instruments',
      mark: 'III',
      title: 'At the Controls.',
      line: 'A notebook, a telescope, a little code.',
      body: 'I sketch in Obsidian, build the interface with Vue and TypeScript, and use Three.js to give the sky depth. Codex and Gemini help me test ideas.',
    },
    {
      name: 'Philosophy',
      mark: 'IV',
      title: 'Why Uranus?',
      line: 'I like a world that rolls on its side.',
      body: 'I built this observatory for the freedom to follow a tangent. I ask two AIs to imagine different versions of a scene, try them both, and keep the parts that surprise me.',
    },
  ],
  satellites: [
    {
      name: 'Titania',
      signal: 'GitHub',
      detail: validGithub ? `@${validGithub.slice('https://github.com/'.length)}` : null,
      href: validGithub,
      hash: '#signals',
    },
    {
      name: 'Ariel',
      signal: 'Email',
      detail: validEmail,
      href: validEmail ? `mailto:${validEmail}` : null,
      hash: '#email',
    },
    {
      name: 'Miranda',
      signal: 'Colophon',
      detail: 'Why Uranus?',
      href: null,
      hash: '#why-uranus',
    },
  ],
};
