export const event = {
  name: 'event', title: 'Event', type: 'document',
  fields: [
    { name: 'title', title: 'Title', type: 'string' }, { name: 'slug', title: 'Slug', type: 'slug', options: { source: 'title' } },
    { name: 'eyebrow', title: 'Eyebrow', type: 'string' }, { name: 'heroTitle', title: 'Hero title', type: 'string' },
    { name: 'heroAccent', title: 'Hero accent', type: 'string' }, { name: 'heroCopy', title: 'Hero copy', type: 'text' },
    { name: 'date', title: 'Date', type: 'datetime' }, { name: 'venue', title: 'Venue', type: 'string' },
    { name: 'city', title: 'City', type: 'string' }, { name: 'ageRestriction', title: 'Age restriction', type: 'string' },
    { name: 'storyTitle', title: 'Story title', type: 'string' }, { name: 'storyCopy', title: 'Story copy', type: 'text' },
    { name: 'infoRows', title: 'Info rows', type: 'array', of: [{ type: 'object', fields: [{ name: 'label', type: 'string' }, { name: 'value', type: 'string' }] }] },
    { name: 'published', title: 'Published', type: 'boolean', initialValue: true },
  ],
}

export const ticketType = {
  name: 'ticketType', title: 'Ticket type', type: 'document',
  fields: [{ name: 'event', title: 'Event', type: 'reference', to: [{ type: 'event' }] }, { name: 'name', title: 'Name', type: 'string' }, { name: 'price', title: 'Price (INR)', type: 'number' }, { name: 'inventory', title: 'Inventory', type: 'number' }, { name: 'benefits', title: 'Benefits', type: 'array', of: [{ type: 'string' }] }, { name: 'active', title: 'Active', type: 'boolean', initialValue: true }],
}
