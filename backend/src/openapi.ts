export function buildOpenApiDocument() {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Agent Builder Service',
      version: '1.0.0',
      description: 'Deterministic simulator of the Agent Studio builder stream API.',
    },
    servers: [{ url: '/agent-builder' }],
    paths: {
      '/api/v1/agents': {
        get: {
          summary: 'List built or failed agents',
          parameters: [
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            '200': {
              description: 'List of agent records',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      agents: { type: 'array', items: { type: 'object' } },
                    },
                  },
                },
              },
            },
          },
        },
        post: {
          summary: 'Start or continue an agent build conversation stream',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['message'],
                  properties: {
                    message: { type: 'string', minLength: 1 },
                    threadId: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Server-Sent Events stream of build frames',
              content: {
                'text/event-stream': {
                  schema: { type: 'string' },
                },
              },
            },
            '422': {
              description: 'Validation error',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      detail: {
                        type: 'object',
                        properties: {
                          error: { type: 'string' },
                          code: { type: 'string' },
                          details: {},
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/v1/agents/{id}': {
        get: {
          summary: 'Get agent detail and revision history',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'Agent record' },
            '404': { description: 'Agent not found' },
          },
        },
      },
      '/api/v1/agents/downloads/{filename}': {
        get: {
          summary: 'Download generated Python agent source archive',
          parameters: [
            { name: 'filename', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: {
            '200': {
              description: 'ZIP archive bytes',
              content: { 'application/zip': { schema: { type: 'string', format: 'binary' } } },
            },
            '404': { description: 'Archive not found' },
          },
        },
      },
    },
  };
}
