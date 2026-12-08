@AGENTS.md

## Skills — when to use which

287 skills are installed in `.claude/skills/` (sources and skipped duplicates are listed in `.claude/skills-manifest.json`). Load a skill with the Skill tool when the task matches it. Don't load skills for unrelated domains: the e-commerce skills (cart, checkout, shipping, inventory and similar) and the iOS/SwiftUI skills don't fit this coaching site unless the task really calls for them.

Current stack: Next.js 16 (App Router), React 19, three r186, @react-three/fiber 9.8, @react-three/drei 10.7, `motion` 14. GSAP and Lenis are **not** installed. Add them only when a task needs what Motion can't do.

| Task | Primary skills | Supporting |
|---|---|---|
| 3D hero / animated 3D background (e.g. `src/components/website/HeroScene3D.tsx`) | `threejs-react-three-fiber`, `r3f-fundamentals`, `r3f-animation` | `threejs-performance`, `r3f-shaders`, `threejs-shaders`, `r3f-postprocessing`, `threejs-lighting`, `threejs-materials`, `web3d-integration-patterns`, `threejs-webgl-expert` |
| 3D models / assets | `threejs-asset-pipeline`, `r3f-loaders`, `threejs-loaders` | `blender-web-pipeline`, `spline-interactive` |
| Page / route transitions | `vercel-react-view-transitions` (React `<ViewTransition>`, built into Next 16) | `motion-framer` (AnimatePresence) |
| UI motion, micro-interactions, scroll reveal | `motion-framer` | `motion-art-direction`, `react-spring-physics`, `scroll-reveal-libraries` |
| Smooth scrolling / scroll choreography | `lenis-react` + `gsap-scrolltrigger` | `gsap-core`, `gsap-timeline`, `gsap-react`, `gsap-performance`, `gsap-motion-expert` |
| Premium / award-level visual direction | `premium-web-design`, `ui-ux-pro-max`, `awwwards-web-design`, `modern-web-design` | style skills (`immersive`, `futuristic`, `glassmorphism`, `premium`, ...), `frontend-design` |
| Performance of heavy pages | `web-performance-expert`, `threejs-performance`, `gsap-performance` | `vercel-react-best-practices` |
| Up-to-date library docs | `context7-mcp` / `find-docs` (context7 MCP in `.mcp.json`) | `node_modules/next/dist/docs/` for Next.js |

Motion rules for every animation: respect `prefers-reduced-motion`, give 3D a lighter path on mobile or low-power devices, lazy-load or `dynamic()`-import WebGL, never block LCP on a 3D canvas, and don't use CSS `scroll-behavior: smooth` together with Lenis.
