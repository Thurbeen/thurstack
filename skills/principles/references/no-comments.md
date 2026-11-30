# no-comments

**Rule.** Write no comments in code. Express intent through names, types, small functions, tests
and module structure. A repository's own comment rule wins.

**Exceptions.** Licence headers; constraints forced by an external dependency, platform or
protocol; lint suppressions for faulty or style-only rules; directives a tool reads; doc comments
that define a public contract; links to an issue or standard that explains a constraint.

**When code needs explaining.** Rename, extract, add a type or rearrange. Until that is done,
put one marker on the exact symbol:

```text
MUST KILL: <rename|extract|type|rearchitect> — <what would make it obvious>
```

**Why.** Comments drift from the code they describe; names and types are checked by the build.

**Check.** No new comment outside the exceptions, and none left near the lines the change touched.
