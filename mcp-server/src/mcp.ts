import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  searchRecipes, getRecipe, listVideos, getVideo, createVideo, updateVideo, addResults, mapError,
  searchRecipesShape, listVideosShape, videoFieldsShape, resultsShape, videoFields, YT_STATUSES,
} from './service.js'

const INSTRUCTIONS = `Mints Recipes CMS.
- Recipes are READ-ONLY: use search_recipes / get_recipe. There is no tool to create or change a recipe.
- YouTube Calendar entries live in the separate youtube_videos collection: list_videos, get_video, create_video, update_video, add_results.
- A video may link to a recipe (recipe_id) as a read-only reference; re-uploads may have no recipe.
- Everything you write is a DRAFT in the CMS. Nothing is ever published to YouTube.
- Titles: Devanagari promise first, then "| English keyword"; never end with "| MintsRecipes". Thumbnail text: Devanagari, max 3 words, no words repeated from the title.
- Only make claims supported by the recipe text or transcript: no health claims, no shelf-life claims unless stated, no "bina maida/tel/cheeni" unless true.
- Statuses: ${YT_STATUSES.join(', ')}. Dates are YYYY-MM-DD.`

type Json = Record<string, unknown> | unknown[]

async function run(fn: () => Promise<Json>) {
  try {
    const out = await fn()
    return { content: [{ type: 'text' as const, text: JSON.stringify(out, null, 2) }] }
  } catch (e) {
    const err = mapError(e)
    return { isError: true, content: [{ type: 'text' as const, text: `Error ${err.status}: ${err.message}` }] }
  }
}

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }

export function buildMcpServer(): McpServer {
  const server = new McpServer({ name: 'mints-recipes-cms', version: '1.0.0' }, { instructions: INSTRUCTIONS })

  // ── Recipes: read only ──
  server.registerTool('search_recipes', {
    title: 'Search recipes (read-only)',
    description: 'Search the Mints Recipes library by name or SL.No, tags, category and status. Returns id, SL.No, name, tags, categories, status. Read-only.',
    inputSchema: searchRecipesShape,
    annotations: READ,
  }, args => run(() => searchRecipes(args)))

  server.registerTool('get_recipe', {
    title: 'Get a recipe (read-only)',
    description: 'Get one recipe by id or SL.No: full recipe text (ingredients + method), tags, categories, date, platforms, and any linked YouTube calendar entries. Read-only.',
    inputSchema: {
      id: z.string().optional().describe('Recipe record id'),
      sl_no: z.number().int().positive().optional().describe('Recipe SL.No'),
    },
    annotations: READ,
  }, args => run(() => getRecipe(args)))

  // ── YouTube calendar ──
  server.registerTool('list_videos', {
    title: 'List YouTube calendar entries',
    description: 'List YouTube Calendar entries, optionally filtered by upload date range, status and type. Returns summary rows sorted by upload date.',
    inputSchema: listVideosShape,
    annotations: READ,
  }, args => run(() => listVideos(args)))

  server.registerTool('get_video', {
    title: 'Get a YouTube calendar entry',
    description: 'Get every field of one YouTube Calendar entry: titles, description, tags, script, translations, dubbing checklist, re-upload stats and results.',
    inputSchema: { id: z.string().describe('youtube_videos record id') },
    annotations: READ,
  }, ({ id }) => run(() => getVideo(id)))

  server.registerTool('create_video', {
    title: 'Create a YouTube calendar entry',
    description: 'Create a new YouTube Calendar entry (writes ONLY to youtube_videos; never creates or changes a recipe). video_name and type are required. Optionally link an existing recipe with recipe_id.',
    inputSchema: { ...videoFieldsShape, video_name: z.string().min(1).max(300), type: z.enum(['New', 'Re-upload']) },
    annotations: WRITE,
  }, args => run(() => createVideo(videoFields.parse(args), 'mcp')))

  server.registerTool('update_video', {
    title: 'Update a YouTube calendar entry',
    description: 'Partially update a YouTube Calendar entry: pass only the fields to change. Writes ONLY to youtube_videos.',
    inputSchema: { id: z.string().describe('youtube_videos record id'), fields: videoFields.describe('Fields to change') },
    annotations: WRITE,
  }, ({ id, fields }) => run(() => updateVideo(id, fields, 'mcp')))

  server.registerTool('add_results', {
    title: 'Add performance results',
    description: 'Record results for a published video: day-7 retention at 30 s (%), day-7 CTR (%), day-14 views, subscribers per 1,000 views.',
    inputSchema: { id: z.string().describe('youtube_videos record id'), ...resultsShape },
    annotations: WRITE,
  }, ({ id, ...results }) => run(() => addResults(id, results, 'mcp')))

  return server
}
