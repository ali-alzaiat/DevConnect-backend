/**
 * Languages a snippet can be saved as. The ids match Shiki's grammar names,
 * so the frontend can load the grammar for a snippet without a lookup table.
 * Adding a language here is enough for the API; the frontend list labels it.
 */
export const SNIPPET_LANGUAGES = [
  'plaintext',
  'bash',
  'c',
  'cpp',
  'csharp',
  'css',
  'dart',
  'dockerfile',
  'go',
  'graphql',
  'html',
  'java',
  'javascript',
  'json',
  'jsx',
  'kotlin',
  'markdown',
  'php',
  'python',
  'ruby',
  'rust',
  'scss',
  'sql',
  'swift',
  'tsx',
  'typescript',
  'xml',
  'yaml',
] as const;

export type SnippetLanguage = (typeof SNIPPET_LANGUAGES)[number];
