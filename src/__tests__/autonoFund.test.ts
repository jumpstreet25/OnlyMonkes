import { parseFundAmount, fmtSol, needsFunding, minTradeSol } from '@/lib/autonoFund';

describe('AutonoMonke fund amounts', () => {
  it('accepts normal amounts, comma decimals', () => {
    expect(parseFundAmount('0.75')).toBe(0.75);
    expect(parseFundAmount('1,5')).toBe(1.5);
    expect(parseFundAmount(' 2 ')).toBe(2);
  });
  it('refuses zero, junk and over the 10 SOL cap', () => {
    for (const v of ['', '0', '-1', 'abc', '10.01', '1e9', '.']) expect(parseFundAmount(v)).toBeNull();
  });
  it('formats balances', () => {
    expect(fmtSol(0)).toBe('0');
    expect(fmtSol(0.0004)).toBe('<0.001');
    expect(fmtSol(0.4213)).toBe('0.421');
  });
  it('needs one trade plus fees, not just a few lamports', () => {
    expect(minTradeSol(undefined)).toBeCloseTo(0.11);
    expect(minTradeSol(0.25)).toBeCloseTo(0.26);
    expect(needsFunding(0.01, undefined)).toBe(true);
    expect(needsFunding(0.11, undefined)).toBe(false);
    expect(needsFunding(0.2, 0.25)).toBe(true);
    expect(needsFunding(null, undefined)).toBe(false);
  });
});
