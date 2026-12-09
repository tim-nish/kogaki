// The src/ dependency rule (kogaki#1746): two src/ files that reach each other are one workflow split across two
// homes. The lane rules beside it named workflows and playgrounds removed at kogaki#2085 and left with them. This file
// is the rule's only carrier; checks/check-dependency-rules.sh runs it.
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      comment: "Two src/ files that reach each other are one workflow split across two homes (kogaki#1746).",
      severity: "error",
      from: { path: "^src/" },
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "node_modules" },
  },
};
