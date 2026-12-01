import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: '.', testMatch: 'security.spec.ts', reporter: 'list' });
