import { defineConfig } from 'sanity'
import { structureTool } from 'sanity/structure'
import { event, ticketType } from './sanity/schema'
export default defineConfig({ name: 'inferno', title: 'New Year Inferno', projectId: 'v8a53peq', dataset: 'production', plugins: [structureTool()], schema: { types: [event, ticketType] } })
