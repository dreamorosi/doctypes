import { defineConfig } from '../../src/index.ts';

export default defineConfig({
  root: '../fixtures/shop',
  packages: ['packages/*'],
  outDir: '../../site/docs/api',
  externalLinks: { Missing: 'https://example.com' },
  showProtected: true,
  pages: [
    {
      path: 'cart/cart.md',
      title: 'Cart',
      package: '@shop/cart',
      symbols: ['Cart'],
    },
    {
      path: 'cart/other.md',
      title: 'Other',
      package: '@shop/cart',
      entryPoints: ['.', './types'],
    },
    { path: 'money.md', title: 'Money', package: '@shop/money' },
  ],
});
