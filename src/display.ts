// Output a cookbook shows as rendered markdown; with COOKSAFE_RENDER=1 the block is printed
// between marker lines, so a program that runs the cookbook can find it.

export class Markdown {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

export function markdown(text: string): Markdown {
  return new Markdown(text);
}

export function display(value: Markdown | string): void {
  if (value instanceof Markdown && process.env.COOKSAFE_RENDER === "1") {
    console.log("\x1ecooksafe:markdown:begin");
    console.log(value.text);
    console.log("\x1ecooksafe:markdown:end");
  } else {
    console.log(value instanceof Markdown ? value.text : value);
  }
}
