# Abstract Classes Carry an Abstract Chip

## Status

Accepted

## Context

An abstract class looked like any other class. jsii flags one with
`abstract: true`, and in aws-cdk-lib 2.278.0 that is 231 of its 3,541 classes:
68 constructs and 163 plain classes. `aws_lambda.Code`, `aws_events.Schedule`
and `aws_lambda.FunctionBase` are among them. A reader cannot construct one;
they reach it through a static factory or a subclass. The type page's chip row
already names the kind and the stability, so it is the place a reader scans for
what a type is.

## Decision

**A class jsii flags `abstract` gets an Abstract chip between its kind chip and
its stability chip.** `aws_lambda.Code` reads `Class | Abstract | Stable` and
`aws_lambda.FunctionBase` reads `L2 construct | Abstract | Stable`. The chip
qualifies the kind, so it sits right after it, and the kind chip keeps its own
text and color. Only a class can be abstract in jsii, so `renderTypeHeaderFor`
reads the flag from a class type alone.

**The chip is outlined, not filled.** It takes the shared `.type-chip`
geometry and a transparent fill, and its ink is `--th-chip-neutral-text`. A
filled chip would read as a second kind or a stability level; an outline in
the neutral ink reads as a remark about the kind. With no fill, the label and
its `currentColor` edge sit on the page itself: 9.4:1 on `#ffffff` in light
and 12.1:1 on `#161d26` in dark, so it clears the 7:1 the other chip labels
clear.

## Consequences

- The Markdown twin reads its classification line from the chip row, so an
  abstract class's twin reads `Class · Abstract · Stable`.
- A level-less construct or a plain class now has two chips in the neutral
  ink. The fill tells them apart: the kind chip is filled, the Abstract chip
  is not.
- At 375px the longest row, `L2 construct | Abstract | Stable`, still fits on
  one line above the page actions.
