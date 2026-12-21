// Release builds only: drops console.log / .debug / .info calls (80+ in src/) so they cost
// nothing on the phone. console.warn and console.error stay (Sentry and real problems use them).
const DROPPED = new Set(['log', 'debug', 'info']);

module.exports = function removeConsoleLog({ types: t }) {
  return {
    name: 'om-remove-console-log',
    visitor: {
      CallExpression(path) {
        const callee = path.node.callee;
        if (!t.isMemberExpression(callee) || callee.computed) return;
        if (!t.isIdentifier(callee.object, { name: 'console' })) return;
        if (!t.isIdentifier(callee.property) || !DROPPED.has(callee.property.name)) return;
        if (path.scope.hasBinding('console')) return;
        if (path.parentPath.isExpressionStatement()) path.parentPath.remove();
        else path.replaceWith(t.unaryExpression('void', t.numericLiteral(0)));
      },
    },
  };
};
