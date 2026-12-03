// record-schema/formats — the named forms of a text that a schema under schema/ asks for with `format`: each its
// form and the words a refusal says it by.
import { CITE } from "../unit-address.mjs";

export const SNAKE_WORD = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

export const FORMATS = Object.freeze({
  "snake-word": { form: SNAKE_WORD, says: "one snake_case word" },
  "source-id": { form: /^S[1-9][0-9]*$/, says: "of the form S<n>" },
  "unit-cite": { form: CITE, says: "<address>@<hash>" },
  "not-blank": { form: /\S/, says: "a text holding a word" },
  "one-line": { form: /^[^\n]*\S[^\n]*$/, says: "one line holding a word" },
});
