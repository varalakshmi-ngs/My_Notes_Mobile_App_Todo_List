function inlineNuhvinBuildEnvPlugin({ types: t }) {
  const allowedEnvVars = new Set(['NUHVIN_APP_ENV', 'NUHVIN_API_BASE_URL']);
  return {
    name: 'inline-nuhvin-build-env',
    visitor: {
      MemberExpression(path) {
        if (process.env.JEST_WORKER_ID !== undefined) {
          return;
        }
        if (
          path.get('object').matchesPattern('process.env') &&
          t.isIdentifier(path.node.property) &&
          allowedEnvVars.has(path.node.property.name)
        ) {
          const val = process.env[path.node.property.name];
          path.replaceWith(
            typeof val === 'string' && val.trim().length > 0
              ? t.stringLiteral(val.trim())
              : t.identifier('undefined'),
          );
        }
      },
    },
  };
}

module.exports = function (api) {
  api.cache.using(
    () =>
      `${process.env.NUHVIN_APP_ENV ?? ''}|${process.env.NUHVIN_API_BASE_URL ?? ''}|${process.env.JEST_WORKER_ID ?? ''}`,
  );
  return {
    presets: ['module:@react-native/babel-preset'],
    plugins: [
      '@babel/plugin-transform-export-namespace-from',
      inlineNuhvinBuildEnvPlugin,
      'react-native-reanimated/plugin',
    ],
  };
};
