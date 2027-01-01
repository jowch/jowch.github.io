---
title: Ember
line: Reactive notebooks for R, where what you see always matches the code.
order: 2
links:
  - { label: GitHub, href: 'https://github.com/jowch/Ember' }
---

Change a cell and every cell that depends on it reruns. Delete a cell and its variables are gone. Cells run in the order the analysis needs, not the order they sit on the page.

A notebook is a plain R script, so it opens in any editor and runs without Ember. It also records the package versions it used, pinned to a date.

Ember is in early development and not yet on CRAN.

## Where it fits

[Endeavor](/projects/endeavor/) uses Ember for its R notebooks and Pluto for Julia. Ember's interface is a fork of [Pluto](https://plutojl.org)'s.
