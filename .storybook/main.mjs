import theme from '../scripts/theme-plugin.cjs';
export default {
  stories: ['../stories/**/*.stories.@(ts|tsx|js|jsx)'],
  framework: '@storybook/react-vite',
  viteFinal(config) {
    config.plugins.push(theme);
    return config;
  },
  addons: ['@storybook/addon-links', '@storybook/addon-docs'],
  typescript: { reactDocgen: 'react-docgen' },
};
