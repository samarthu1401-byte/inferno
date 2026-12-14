import { defineConfig } from 'sanity'
import { structureTool } from 'sanity/structure'
import { visionTool } from '@sanity/vision'
import { event, ticketType, pastEdition, siteSettings } from './schema'

export default defineConfig({
  name: 'inferno',
  title: 'New Year Inferno',
  projectId: 'v8a53peq',
  dataset: 'production',
  plugins: [structureTool(), visionTool()],
  schema: { types: [event, ticketType, pastEdition, siteSettings] },
})
