module.exports = function (api) {
  api.cache(true);
  return {
    presets: [require.resolve('babel-preset-expo')],
    plugins: [require.resolve('@babel/plugin-transform-export-namespace-from')],
  };
};
