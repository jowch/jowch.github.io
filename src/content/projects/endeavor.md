---
title: Endeavor
line: Analyze data with an AI agent, and keep a notebook you can check and rerun.
order: 1
links:
  - { label: Website, href: 'https://jowch.github.io/Endeavor/' }
  - { label: GitHub, href: 'https://github.com/jowch/Endeavor' }
---

You ask in a chat. The agent writes and runs code in a live Julia or R notebook beside it, while you watch, edit and decide what runs.

The chat is where you and the agent talk. The notebook is what you keep: every step of the analysis as code, with its result right next to it, so a colleague can read it, check it and run it again.

<figure>
<img src="/projects/endeavor.webp" width="1600" height="1000" loading="lazy" alt="The Endeavor window: a chat about simulated coin flips on the left, and the notebook with its code and plot on the right" />
<figcaption>The agent proposes a change to two cells. Nothing runs until you say so.</figcaption>
</figure>

It runs on your computer, on a server over ssh, or in a job on a cluster, next to your data.

## Without the app

[EndeavorMCP](https://github.com/jowch/EndeavorMCP) is the same set of notebook tools as a plugin for an agent you already use. You watch the notebook in a browser instead of in the app.
