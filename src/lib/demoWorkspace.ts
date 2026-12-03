import {guessMimeType, isTextFile} from './diff';
import type {WorkspaceFile} from './types';

export const DEMO_GITHUB_INFO = {
  repo: 'acme-studio/prompt-workbench',
  branch: 'main',
};

/**
 * Simulated Google AI Studio workspace files used ONLY when running outside
 * the Chrome Extension runtime (e.g., local preview / browser verification).
 */
export function createInitialDemoStudioFiles(): Record<string, string> {
  return {
    'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Prompt Workbench</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`,
    'package.json': `{
  "name": "prompt-workbench",
  "version": "1.2.0",
  "private": true,
  "dependencies": {
    "react": "^19.0.1",
    "react-dom": "^19.0.1"
  }
}`,
    'src/App.tsx': `import { useState } from 'react';
import { Header } from './components/Header';

export default function App() {
  const [prompt, setPrompt] = useState('');

  return (
    <main className="p-6 max-w-3xl mx-auto">
      <Header title="Prompt Workbench" />
      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Write a prompt..."
      />
    </main>
  );
}`,
    'src/components/Header.tsx': `interface HeaderProps {
  title: string;
}

export function Header({ title }: HeaderProps) {
  return (
    <header className="pb-4 border-b border-slate-200">
      <h1 className="text-xl font-semibold">{title}</h1>
    </header>
  );
}`,
    'src/main.tsx': `import { createRoot } from 'react-dom/client';
import App from './App';

createRoot(document.getElementById('root')!).render(<App />);`,
    'src/legacy/oldHelpers.ts': `// Deprecated helper removed from local repo
export function legacyFormat(input: string): string {
  return input.trim();
}`,
  };
}

/**
 * Simulated external workspace (VS Code / Cursor / GitHub) files containing:
 * - Identical files (index.html, src/main.tsx)
 * - Modified files (package.json, src/App.tsx, src/components/Header.tsx)
 * - Root new file (CHANGELOG.md)
 * - Nested new file (src/utils/formatters.ts) — triggers Upload to Root + orange Drag Me widget
 * - Missing file (src/legacy/oldHelpers.ts) — detected as [Deleted] in Git Changes
 */
export function createInitialDemoSourceFiles(): WorkspaceFile[] {
  const raw: Record<string, string> = {
    'CHANGELOG.md': `# Changelog

## 1.3.0
- Added token counter and prompt formatting utility
- Updated Header to display active preset label`,
    'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Prompt Workbench</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`,
    'package.json': `{
  "name": "prompt-workbench",
  "version": "1.3.0",
  "private": true,
  "dependencies": {
    "lucide-react": "^0.546.0",
    "react": "^19.0.1",
    "react-dom": "^19.0.1"
  }
}`,
    'src/App.tsx': `import { useState } from 'react';
import { Header } from './components/Header';
import { estimateTokens } from './utils/formatters';

export default function App() {
  const [prompt, setPrompt] = useState('');
  const tokens = estimateTokens(prompt);

  return (
    <main className="p-6 max-w-3xl mx-auto space-y-4">
      <Header title="Prompt Workbench" subtitle={\`\${tokens} est. tokens\`} />
      <textarea
        className="w-full min-h-40 rounded-lg border p-3"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Write a structured system prompt..."
      />
    </main>
  );
}`,
    'src/components/Header.tsx': `interface HeaderProps {
  title: string;
  subtitle?: string;
}

export function Header({ title, subtitle }: HeaderProps) {
  return (
    <header className="flex items-baseline justify-between pb-4 border-b border-slate-200">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {subtitle ? <span className="text-xs text-slate-500">{subtitle}</span> : null}
    </header>
  );
}`,
    'src/main.tsx': `import { createRoot } from 'react-dom/client';
import App from './App';

createRoot(document.getElementById('root')!).render(<App />);`,
    'src/utils/formatters.ts': `export function estimateTokens(text: string): number {
  const words = text.trim().split(/\\s+/).filter(Boolean);
  return Math.ceil(words.length * 1.35);
}

export function normalizePrompt(text: string): string {
  return text.replace(/\\r\\n/g, '\\n').trim();
}`,
  };

  return Object.entries(raw)
    .map(([path, content]): WorkspaceFile => ({
      path,
      name: path.split('/').pop() || path,
      size: new TextEncoder().encode(content).byteLength,
      isText: isTextFile(path),
      mimeType: guessMimeType(path),
      status: 'unknown',
      content,
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}
