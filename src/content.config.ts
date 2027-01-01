import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'

const entry = {
  title: z.string(),
  // One sentence under the title, also the page's description
  line: z.string(),
  links: z.array(z.object({ label: z.string(), href: z.string().url() })).default([]),
}

export const collections = {
  projects: defineCollection({
    loader: glob({ pattern: '*.md', base: './src/content/projects' }),
    schema: z.object({ ...entry, order: z.number() }),
  }),
  // Writing joins the menu once there is a post here
  posts: defineCollection({
    loader: glob({ pattern: '*.md', base: './src/content/posts' }),
    schema: z.object({ ...entry, date: z.coerce.date() }),
  }),
}
