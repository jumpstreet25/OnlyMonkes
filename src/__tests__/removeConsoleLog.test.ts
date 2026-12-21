const babel = require('@babel/core');
const plugin = require('../../scripts/babel/removeConsoleLog');

const run = (code: string) =>
  babel.transformSync(code, { plugins: [plugin], configFile: false, babelrc: false }).code as string;

describe('removeConsoleLog babel plugin', () => {
  it('drops log/debug/info statements but keeps warn and error', () => {
    const out = run('console.log("a"); console.debug(1); console.info(2); console.warn("w"); console.error("e");');
    expect(out).not.toMatch(/console\.(log|debug|info)/);
    expect(out).toContain('console.warn("w")');
    expect(out).toContain('console.error("e")');
  });
  it('keeps arrow bodies valid when the call is an expression', () => {
    const out = run('const f = () => console.log("x"); const g = a && console.log(a);');
    expect(out).toContain('void 0');
    expect(out).not.toContain('console');
  });
  it('leaves a shadowed console alone', () => {
    const out = run('function f(console){ console.log(1) }');
    expect(out).toContain('console.log(1)');
  });
});
