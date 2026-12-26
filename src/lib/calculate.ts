/** Računa izraz sa + - * / i zagradama, ili vraća null ako nije ispravan. Decimale mogu biti i sa zarezom. */
export function calculate(expression: string): number | null {
  const tokens = expression.replace(/(\d),(\d)/g, "$1.$2").replace(/×/g, "*").replace(/[÷:]/g, "/").replace(/−/g, "-").match(/\d+(?:\.\d+)?|[-+*/()%]|\S/g) ?? [];
  let index = 0;

  const readValue = (): number => {
    const token = tokens[index++];
    if (token === "-") return -readValue();
    let value: number;
    if (token === "(") {
      value = readSum();
      if (tokens[index++] !== ")") return NaN;
    } else value = token !== undefined && /^\d/.test(token) ? Number(token) : NaN;
    while (tokens[index] === "%") {
      index++;
      value /= 100;
    }
    return value;
  };
  const readProduct = (): number => {
    let value = readValue();
    while (tokens[index] === "*" || tokens[index] === "/") value = tokens[index++] === "*" ? value * readValue() : value / readValue();
    return value;
  };
  function readSum(): number {
    let value = readProduct();
    while (tokens[index] === "+" || tokens[index] === "-") value = tokens[index++] === "+" ? value + readProduct() : value - readProduct();
    return value;
  }

  const result = readSum();
  return index === tokens.length && Number.isFinite(result) ? Math.round(result * 1e6) / 1e6 : null;
}
