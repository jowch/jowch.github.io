---
title: Masque.jl
line: Makie plots you can hover, click and select in a Pluto notebook.
order: 3
links:
  - { label: Documentation, href: 'https://jowch.github.io/Masque.jl/stable/' }
  - { label: GitHub, href: 'https://github.com/jowch/Masque.jl' }
---

A static figure answers the question you had when you made it. Masque lets the reader keep asking. Hover over a point to see what it is, or drag a box around a few, and the rest of the notebook reacts to what you picked.

<figure>
<video src="/projects/masque.mp4" poster="/projects/masque.webp" width="1448" height="732" controls muted playsinline preload="none" aria-label="Dragging a box over cars in one plot highlights the same cars in a second plot"></video>
<figcaption>Two linked plots. Picking cars in one picks them in the other.</figcaption>
</figure>

Tooltips and selection still work in a static HTML export, so a notebook you send someone stays explorable.

## Where it fits

Ask [Endeavor](/projects/endeavor/) for an interactive plot in a Julia notebook, and its agent uses Masque unless you name another package.
