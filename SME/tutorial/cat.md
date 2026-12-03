# One sentence, two things

The text:

> The cat sleeps on the mat.

## What the reading finds

A Role is a kind of thing the text speaks of. This text speaks of two: a creature and the place it lies.

A Relation is something the text says holds between two Roles. Here there is one: the creature lies on the place.

Every Role and every Relation is written twice. Its Abstraction says it in general words, which name nothing the text names. Its Target gives the text's own words for it.

The whole record is in [`cat/record.json`](cat/record.json).

## The record in its Abstraction alone

- `r_1` **animal**: A living creature that can rest.
- `r_2` **surface**: A flat thing something can lie on.
- `c_1` **rests_on**: {r_1} rests on {r_2}.

`read --print sentences` writes `c_1` as "animal rests on surface."

## The record in its Target alone

- `r_1`: "The cat"
- `r_2`: "the mat"
- `c_1`: "sleeps on"

## What check says

The record as it stands:

```check record.json
accepted
```

In [`cat/refused-1.json`](cat/refused-1.json) the Target of `r_2` is changed to a word the text does not have:

```json
"words": ["the rug"]
```

```check refused-1.json
r_2 target.t_1.words: does not occur in the text: "the rug"
```

In [`cat/refused-2.json`](cat/refused-2.json) the Abstraction of `r_1` is given the text's own word as its name:

```json
"name": "cat"
```

```check refused-2.json
r_1 abstraction.name: is the text's own words: "cat"
```

The name has to say what kind of thing it is, in words of its own.
