const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { babel } = require('@rollup/plugin-babel');
const commonjs = require('@rollup/plugin-commonjs');
const json = require('@rollup/plugin-json');
const { nodeResolve } = require('@rollup/plugin-node-resolve');
const replace = require('@rollup/plugin-replace');
const { terser } = require('rollup-plugin-terser');
const pkg = require('./package.json');

const extensions = ['.js', '.jsx', '.ts', '.tsx', '.json'];
const external = [
  ...Object.keys(pkg.dependencies),
  ...Object.keys(pkg.peerDependencies),
];

function bundle(file, environment) {
  const production = environment === 'production';
  return {
    input: 'src/index.tsx',
    external,
    output: {
      file: 'dist/' + file,
      format: environment ? 'cjs' : 'es',
      exports: 'named',
      sourcemap: true,
    },
    onwarn(warning, warn) {
      if (warning.code === 'UNRESOLVED_IMPORT')
        throw new Error(warning.message);
      warn(warning);
    },
    plugins: [
      require('./scripts/theme-plugin.cjs'),
      nodeResolve({ extensions }),
      json(),
      commonjs({ extensions: ['.js'] }),
      babel({
        babelHelpers: 'bundled',
        extensions: ['.ts', '.tsx'],
        presets: [
          ['@babel/preset-env', { modules: false, loose: true }],
          '@babel/preset-react',
          '@babel/preset-typescript',
        ],
        plugins: [
          ['babel-plugin-polyfill-regenerator', { method: 'usage-pure' }],
        ],
      }),
      environment &&
        replace({
          preventAssignment: true,
          'process.env.NODE_ENV': JSON.stringify(environment),
        }),
      production &&
        terser({
          numWorkers: 2,
          compress: { keep_infinity: true, pure_getters: true, passes: 10 },
          output: { comments: false },
          toplevel: true,
        }),
      !environment && {
        name: 'vault-package',
        generateBundle() {
          execFileSync('tsc', ['-p', 'tsconfig.build.json'], {
            stdio: 'inherit',
          });
          this.emitFile({
            type: 'asset',
            fileName: 'index.js',
            source: readFileSync('scripts/index.cjs'),
          });
        },
      },
    ],
  };
}

module.exports = [
  bundle('react-vault.esm.js'),
  bundle('react-vault.cjs.development.js', 'development'),
  bundle('react-vault.cjs.production.min.js', 'production'),
];
