# Kinds of test

One row per kind. "Runs" says where it costs least: `gate` is every commit, `schedule` is a
nightly or on-demand job in the project's existing CI. "Bites when" is the break that must turn
it red.

| Kind | Guards | Choose when | Skip when | Runs | Bites when |
| --- | --- | --- | --- | --- | --- |
| unit | A rule inside one function or type | The logic branches, computes or converts | It would only restate the code or mock everything it touches | gate | The rule's condition or formula changes |
| integration | Two parts that meet: a query and its database, a handler and its store | The bug would live in the seam, not in either side | The seam is a plain call already covered end to end | gate | One side changes shape: a column, a field, an error |
| end-to-end / acceptance | A user-visible behaviour, driven from outside | An acceptance criterion describes it; it is the `test-first` test | A smaller kind proves the same criterion as well | gate | The behaviour the criterion names breaks |
| architecture | Dependency rules: layers, module boundaries, forbidden imports | The project states a rule about who may depend on whom | No such rule exists, or the language enforces it | gate | A forbidden import is added |
| approval / snapshot | Output people rely on byte for byte: a report, a CLI transcript, a generated file | The output is large and reviewed by eye once | The output changes on every run, or a few assertions say it better | gate | The output changes without the approved file changing |
| property-based | A law that holds for every input: round trip, order, sum, idempotence | A law can be stated and examples miss cases | No law beyond the examples exists | gate | The law breaks for some generated input |
| contract | An API shape another team or service consumes | A consumer outside this repository relies on it | Every consumer lives in this repository and its tests run here | gate | A field the consumer reads is renamed or dropped |
| mutation | The suite's power to catch changes in critical code | A module is critical and its tests are suspected weak | The suite is small enough to prove by hand (step 5) | schedule | A surviving mutant shows a line no test guards |
| performance / benchmark | A time or memory budget, with a regression threshold against a baseline | A budget is stated or a hot path has regressed before | No budget exists and nothing is slow | gate when short, else schedule | The code gets slower than the threshold allows |
| load | Behaviour under concurrent use: latency, errors, saturation | The service takes traffic with a stated objective | It runs for one user or one batch | schedule | Latency or errors pass the objective at the target load |
| fuzz | Parsers and decoders fed hostile input | Input crosses a trust boundary into a parser | All input comes from the project itself | schedule; the crash corpus in the gate | A crash, hang or unbounded allocation on some input |
| security / static analysis | Known vulnerable dependencies, injection, secrets, unsafe calls | Any shipped code; the project already runs a scanner or its ecosystem has a standard one | The ecosystem's scanner already runs in the gate | gate | A vulnerable version or a tainted call is added |
| accessibility | A page that people use with a keyboard or a screen reader | The project serves pages to people | It has no user interface | gate | A label, role or contrast rule is broken |
| visual regression | How a page or component looks | Layout is the product and rendering is stable | Markup tests and accessibility checks already catch the breaks | gate when stable, else schedule | A screenshot differs past its threshold |
| migration | Data that must survive a schema or format change, and a restart | The project migrates a database or stored files | It stores nothing between runs | gate | A migration drops, renames or duplicates data |

Per ecosystem, the runner and library the project already has come first. Common ones that need
no service: the standard test runner of the language, a property library for it, its
benchmark harness, and the fuzzing support built into its toolchain where there is one.
