// Resolve Tailwind at build time so browsers never load its Node dependencies.
const config = require.resolve('../tailwind.config.js');
const theme = require.resolve('../src/utils/theme.ts');
module.exports = {
  name: 'vault-theme',
  load(id) {
    if (id !== theme) return null;
    this.addWatchFile(config);
    delete require.cache[config];
    const resolved = require('tailwindcss/resolveConfig')(require(config));
    return 'export default ' + JSON.stringify(resolved.theme) + ';';
  },
};
