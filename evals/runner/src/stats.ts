export function fisherExact(a: number, b: number, c: number, d: number): number {
  const rowOne = a + b;
  const columnOne = a + c;
  const total = a + b + c + d;
  const logFactorial = (n: number) => {
    let sum = 0;
    for (let i = 2; i <= n; i++) sum += Math.log(i);
    return sum;
  };
  const probability = (x: number) =>
    Math.exp(
      logFactorial(rowOne) +
        logFactorial(total - rowOne) +
        logFactorial(columnOne) +
        logFactorial(total - columnOne) -
        logFactorial(total) -
        logFactorial(x) -
        logFactorial(rowOne - x) -
        logFactorial(columnOne - x) -
        logFactorial(total - rowOne - columnOne + x),
    );
  const observed = probability(a);
  let p = 0;
  for (let x = Math.max(0, columnOne - (total - rowOne)); x <= Math.min(rowOne, columnOne); x++) {
    const chance = probability(x);
    if (chance <= observed * (1 + 1e-9)) p += chance;
  }
  return Math.min(1, p);
}
