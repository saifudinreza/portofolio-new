// All portfolio content lives here. Edit this file to update the site,
// no 3D code needs to change.

export type ProjectLink = { label: string; href: string };

export type Project = {
  id: string;
  name: string;
  tagline: string;
  year: string;
  badge?: string;
  color: string;
  stack: string[];
  highlights: string[];
  links: ProjectLink[];
  /** optional 16:9 screenshot in public/ as .webp, with a small copy next to it named '-sm.webp' for the board in the world; without one the card shows a coloured cover */
  image?: string;
  /** which little 3D prop sits on the project pad */
  prop: 'register' | 'house' | 'coins' | 'sofa' | 'bot' | 'phone';
};

export const profile = {
  name: 'Saifudin Reza',
  handle: 'zare',
  role: 'Junior Software Engineer · Full Stack Web Developer',
  location: 'Kendal, Central Java, Indonesia',
  email: 'donojomi@gmail.com',
  summary:
    'Full stack developer specializing in Next.js and Laravel, building AI-integrated SaaS. I ship products end-to-end, from schema design and REST APIs to AI integration, payment gateways, and Docker/Nginx deployment. My flagship, KasirAI, is a live multi-tenant SaaS POS platform for Indonesian SMEs with subscription billing, an AI assistant and 346 passing backend tests. I build with AI coding agents like Claude Code while personally owning the critical logic, and I did all of this while working full-time and completing my Information Systems degree. Open to Junior Software Engineer roles, remote or on-site.',
  links: {
    github: 'https://github.com/saifudinreza',
    linkedin: 'https://linkedin.com/in/saifudin-reza-y2003',
    email: 'mailto:donojomi@gmail.com',
  },
};

export const projects: Project[] = [
  {
    id: 'kasirai',
    name: 'KasirAI',
    tagline: 'Multi-tenant AI-powered POS platform',
    year: '2026',
    badge: 'Flagship · Live',
    color: '#2BA89A',
    stack: ['Next.js 14', 'Laravel 11', 'MySQL', 'Groq + OpenRouter', 'Midtrans', 'Cloudflare R2', 'Fonnte WhatsApp', 'Docker', 'Render', 'Vercel'],
    highlights: [
      'Live multi-tenant SaaS POS for Indonesian SMEs: every store is an isolated tenant, enforced by a Laravel global scope',
      'Subscription billing (Free, Pro, Enterprise) and per-tenant Midtrans keys, with separate webhook paths so payments never mix',
      'AI assistant on Groq with an automatic OpenRouter fallback (circuit breaker) when the rate limit hits',
      'Job queue for AI replies and WhatsApp receipts; product photos on Cloudflare R2 served through a backend proxy',
      '346 backend tests (PHPUnit + Pest) and 20/20 end-to-end tests passing; Docker + Nginx + PHP-FPM on Render, frontend on Vercel',
    ],
    links: [
      { label: 'Visit sikasirai.com', href: 'https://sikasirai.com' },
      { label: 'Source code', href: 'https://github.com/saifudinreza/pos-system' },
    ],
    image: '/projects/kasirai.webp',
    prop: 'register',
  },
  {
    id: 'kostku',
    name: 'KostKu',
    tagline: 'SaaS boarding house management',
    year: '2026',
    color: '#F26B4F',
    stack: ['Next.js 16', 'Laravel', 'PostgreSQL (Neon)', 'Midtrans', 'Groq', 'Fonnte WhatsApp', 'Docker', 'Render', 'Vercel'],
    highlights: [
      'Owners manage properties, rooms, tenancies and one-click monthly invoices; tenants pay online and chat with the owner',
      '40+ REST API endpoints with Sanctum token auth and separate owner and tenant areas',
      'Midtrans Snap payments confirmed by webhook, plus CSV export of invoices and payments',
      'AI-written room descriptions (Groq LLaMA 3.3 70B) and a revenue dashboard with monthly charts',
    ],
    links: [
      { label: 'Visit live app', href: 'https://kostku-app-zeta.vercel.app/' },
      { label: 'Source code', href: 'https://github.com/saifudinreza/kostku-app' },
    ],
    image: '/projects/kostku.webp',
    prop: 'house',
  },
  {
    id: 'trustpay',
    name: 'TrustPay',
    tagline: 'Ledger-based digital wallet',
    year: '2026',
    color: '#F5B83D',
    stack: ['React 18 (Vite)', 'Laravel 13', 'PostgreSQL', 'Midtrans', 'Google OAuth', 'Docker', 'Render', 'Vercel'],
    highlights: [
      'E-wallet with peer-to-peer transfers by email, phone or @username, and a full transaction ledger with CSV and print export',
      'Midtrans Snap top-up, QRIS scan and receive, and bill payments, each protected by a required 6-digit PIN',
      'Google OAuth and WhatsApp OTP login on top of Sanctum token auth',
    ],
    links: [
      { label: 'Visit live app', href: 'https://trust-pay-blush.vercel.app' },
      { label: 'Source code', href: 'https://github.com/saifudinreza/TrustPay' },
    ],
    image: '/projects/trustpay.webp',
    prop: 'coins',
  },
  {
    id: 'loka',
    name: 'Loka Living',
    tagline: 'Furniture e-commerce platform',
    year: '2026',
    badge: 'In development',
    color: '#C68B59',
    stack: ['Next.js 14', 'TypeScript', 'Bun + Elysia', 'PostgreSQL', 'Drizzle ORM', 'Zustand'],
    highlights: [
      'D2C storefront for eco-friendly wood and rattan furniture, built around buyer confidence and a checkout under two minutes',
      'Planned: instant Buy Now, single-screen guest checkout, a 3D / 360° viewer, and Midtrans plus Stripe payments',
      'Full PRD, technical spec and design docs used as context for AI coding agents',
    ],
    links: [{ label: 'Source code', href: 'https://github.com/saifudinreza/Loka-living' }],
    image: '/projects/loka.webp',
    prop: 'sofa',
  },
  {
    id: 'zbot',
    name: 'Z-bot',
    tagline: 'Discord bot for Mobile Legends squad games',
    year: '2026',
    color: '#3E7BD6',
    stack: ['Node.js 22', 'JavaScript', 'discord.js v14', 'SQLite (better-sqlite3)', 'Slash commands'],
    highlights: [
      'Invite friends by DM with Gas, Nanti and Nggak bisa buttons; the answers are summed up in the channel, and Nanti gets a reminder 15 minutes later',
      'Saved squads, lobby posts with a Join button, weekly game nights on a schedule, and stats on who plays the most',
      'Anti-spam limits per invite, per sender and per person, plus a DM opt-out that also stops mentions from scheduled games',
      'Admin moderation from a phone (roles, nicknames, timeout, kick and ban with a confirmation step), logged to a channel',
    ],
    links: [{ label: 'Source code', href: 'https://github.com/saifudinreza/z-bot' }],
    image: '/projects/zbot.webp',
    prop: 'bot',
  },
  {
    id: 'agentmon',
    name: 'AgentMon',
    tagline: 'Review-first phone monitor for coding agents',
    year: '2026',
    badge: 'Beta',
    color: '#7C6FE0',
    stack: ['TypeScript', 'Node.js 22', 'pnpm monorepo', 'PWA', 'E2E encryption', 'Vitest', 'GitHub Actions'],
    highlights: [
      'Review Claude Code actions from your phone before they run: a diff you accept or reject per hunk (swipe the card), a risk level with its reason, and rules that auto-approve the clearly safe ones',
      'Turn review after the agent finishes: recap, combined diff, feedback the agent reads, or one-tap rollback to a git checkpoint',
      'Laptop daemon on 127.0.0.1 with token auth and Host checks; the self-hosted relay only forwards end-to-end encrypted messages between paired devices',
      'Installs through Claude Code hooks, so there is no replacement command and no account. Beta, installed from the repo; Codex is not supported yet',
    ],
    links: [
      { label: 'Download', href: 'https://agentmon-site.pages.dev/#unduh' },
      { label: 'Source code', href: 'https://github.com/saifudinreza/agentmon' },
    ],
    image: '/projects/agentmon.webp',
    prop: 'phone',
  },
];

export const skillGroups: { title: string; items: string[] }[] = [
  { title: 'Frontend', items: ['React.js', 'Next.js', 'TypeScript', 'JavaScript (ES6+)', 'Zustand', 'TanStack Query', 'Tailwind CSS', 'React Three Fiber', 'PWA', 'Bootstrap', 'HTML5', 'CSS3'] },
  { title: 'Backend', items: ['Laravel', 'PHP', 'Node.js', 'Bun + ElysiaJS', 'Java + Spring Boot', 'RESTful API Design', 'Sanctum Auth', 'MVC Pattern'] },
  { title: 'Database', items: ['MySQL', 'PostgreSQL', 'SQLite', 'Eloquent ORM', 'Drizzle ORM', 'Spring Data JPA', 'ERD Design', 'Query Optimization'] },
  { title: 'AI & Integrations', items: ['Groq API', 'OpenRouter', 'Midtrans (multi-tenant)', 'Google OAuth', 'Fonnte WhatsApp API', 'Cloudflare R2', 'discord.js'] },
  { title: 'AI Coding Agents', items: ['Claude Code', 'Claude Code hooks', 'OpenCode', 'Google Antigravity', 'Agent skills & MCP', 'Spec-driven development'] },
  { title: 'DevOps & Testing', items: ['Git', 'GitHub', 'GitHub Actions', 'Docker', 'Nginx', 'PHP-FPM', 'Vercel', 'Render', 'pnpm monorepo', 'PHPUnit + Pest', 'Vitest', 'bun test', 'Postman'] },
];

/** Short labels printed on the knockable crates in the warehouse */
export const crateSkills = [
  'React', 'Next.js', 'Laravel', 'PHP', 'MySQL', 'Postgres', 'Tailwind', 'Zustand',
  'Docker', 'Nginx', 'Git', 'Vercel', 'Render', 'Midtrans', 'LLaMA', 'Claude Code',
];

export const education = [
  { title: 'Bachelor of Information Systems', place: 'Universitas Terbuka (Open University)', detail: 'Graduated 2026' },
  { title: 'Senior High School', place: 'SMA Muhammadiyah Imam Syuhodo (Islamic Boarding School)', detail: '' },
];

export const certifications = [
  { title: 'Full Stack Web Development Bootcamp', issuer: 'Dibimbing.id', detail: '2025 · Final score 97.26 (A+)' },
  { title: 'AWS Cloud & Generative AI Fundamentals', issuer: 'Dicoding Indonesia', detail: 'ID RVZKG98ROXD5 · valid until 2028' },
  { title: 'Python Programming Fundamentals', issuer: 'Dicoding Indonesia', detail: 'ID 07Z63N3DJZQR · valid until 2028' },
];

export const experience = [
  { title: 'Warehouse Operator', place: 'PT Sango Ceramics Indonesia', period: '2023 to present', detail: 'Daily stock checks and inventory records in a warehouse management system, while building software after hours.' },
  { title: 'Store Crew / Store Officer', place: 'PT Sumber Alfaria Trijaya Tbk (Alfamart)', period: 'Prior', detail: 'Store operations including inventory, cash handling, customer service, and financial reporting.' },
];
