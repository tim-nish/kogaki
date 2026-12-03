# Two Relations, joined

The text:

> The farmer plants seeds. Then the rain waters them.

## What the reading finds

A Role is a kind of thing the text speaks of: a person, what they put in the ground, and the weather.

A Relation is something the text says holds between two Roles, or between two Relations. Here two hold between Roles, and a third joins those two: one comes before the other.

Each is written twice. Its Abstraction uses general words, with each Role it names written as its id in braces. Its Target keeps the text's own words.

The whole record is in [`seeds/record.json`](seeds/record.json).

## The record in its Abstraction alone

- `r_1` **grower**: A person who raises crops.
- `r_2` **germ**: A small thing from which a plant grows.
- `r_3` **weather**: A natural condition that brings water.
- `c_1` **sows**: {r_1} puts {r_2} in the ground.
- `c_2` **feeds**: {r_3} gives {r_2} what it needs.
- `h_1` **sequence**: {c_1} comes before {c_2}.

## The record in its Target alone

- `r_1`: "The farmer"
- `r_2`: "seeds"
- `r_3`: "the rain"
- `c_1`: "plants"
- `c_2`: "waters"
- `h_1`: "Then"

## What check says

The record as it stands:

```check record.json
accepted
```

Had the text said only "The farmer plants seeds. The rain waters them.", the join would be stated by the order of the sentences alone. Its words are then empty, and that is accepted ([`seeds/order-alone.json`](seeds/order-alone.json)):

```json
"target": [{"text": "t_1", "words": []}]
```

```check order-alone.json
accepted
```

`read` counts such joins on one line, `joins stated by no word: 1`.

In [`seeds/refused-1.json`](seeds/refused-1.json) the Abstraction of `c_1` writes a Role's own words outside its braces:

```json
"holds": "{r_1} puts {r_2} in the ground, the seeds."
```

```check refused-1.json
c_1 abstraction.holds: writes r_2's words outside braces: "seeds"
```

In [`seeds/refused-2.json`](seeds/refused-2.json) the name of `h_1` is not one lower-case word:

```json
"name": "Sequence"
```

```check refused-2.json
h_1 abstraction.name: is not one lower-case word joined by underscores: "Sequence"
```
