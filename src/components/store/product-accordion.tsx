"use client";

import { Accordion } from "radix-ui";

export function ProductAccordion({ sections }: { sections: { title: string; body: React.ReactNode }[] }) {
  return (
    <Accordion.Root type="multiple" defaultValue={["s0"]} className="divide-y divide-border border-y border-border">
      {sections.map((s, i) => (
        <Accordion.Item key={s.title} value={`s${i}`}>
          <Accordion.Header>
            <Accordion.Trigger className="group flex w-full items-center justify-between py-4 text-left font-semibold text-plum">
              {s.title}
              <span aria-hidden className="text-xl transition-transform group-data-[state=open]:rotate-45">+</span>
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Content className="pb-5 text-charcoal/85">{s.body}</Accordion.Content>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
