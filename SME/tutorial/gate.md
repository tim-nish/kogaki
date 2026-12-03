# A Relation needs the text's words

The text:

> The guard opens the gate. The gate is old and heavy.

## What the reading finds

A Role is a kind of thing the text speaks of: here, a person who lets others pass and the thing in their way.

A Relation is something the text says holds between two Roles: here, the person clears the way.

Each is written twice. Its Abstraction uses general words of its own. Its Target keeps the text's own words, and what the text says of a Role alone, its attributes.

The whole record is in [`gate/record.json`](gate/record.json).

## The record in its Abstraction alone

- `r_1` **keeper**: A person who controls who may pass.
- `r_2` **barrier**: A thing that stands in the way of passing.
- `c_1` **unblocks**: {r_1} clears the way past {r_2}.

## The record in its Target alone

- `r_1`: "The guard"
- `r_2`: "the gate", "The gate"; of it alone the text says "old and heavy"
- `c_1`: "opens"

## What check says

The record as it stands:

```check record.json
accepted
```

In [`gate/refused-1.json`](gate/refused-1.json) the Relation keeps no words of the text:

```json
"target": [{"text": "t_1", "words": []}]
```

```check refused-1.json
c_1 target.t_1.words: is empty, so the text does not state it
```

A Relation the text does not state in words is not part of the reading.

In [`gate/refused-2.json`](gate/refused-2.json) the guard is given an attribute that names the gate:

```json
"attributes": ["opens the gate"]
```

```check refused-2.json
r_1 target.t_1.attributes: carries r_2's words, so it states a Relation: "opens the gate"
```

A phrase that names a second Role says how the two stand, so it belongs to a Relation, not to one Role.
