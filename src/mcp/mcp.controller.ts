import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Logger,
  Post,
  Req,
  Res,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ApiTokenScopes } from 'src/auth/decorator/api-token-scopes.decorator';
import type { AuthenticatedRequest } from 'src/auth/guard/jwt-auth.guard';
import { API_TOKEN_SCOPES } from 'src/api-token/api-token.scopes';
import { McpService } from './mcp.service';

const METHOD_NOT_ALLOWED = {
  jsonrpc: '2.0',
  error: { code: -32000, message: 'Method not allowed. Use POST.' },
  id: null,
};

/**
 * Model Context Protocol endpoint (Streamable HTTP, stateless): AI assistants
 * connect to POST /mcp with "Authorization: Bearer dc_pat_...". A fresh
 * server is built per request, so any API instance can answer any call.
 * It speaks JSON-RPC rather than REST, so it is left out of the OpenAPI spec.
 */
@ApiExcludeController()
@Controller({ path: 'mcp', version: VERSION_NEUTRAL })
export class McpController {
  private readonly logger = new Logger(McpController.name);

  constructor(private mcpService: McpService) {}

  @Post()
  @ApiTokenScopes() // Any valid token; each tool checks its own scope
  async handle(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    // Signed-in users (JWT) may use every tool; tokens only their scopes
    const scopes = req.apiToken?.scopes ?? API_TOKEN_SCOPES;
    const server = this.mcpService.createServer(req.user!, scopes);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      this.logger.error(`MCP request failed: ${(err as Error).message}`);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: null,
        });
      }
    }
  }

  // Stateless server: there is no SSE stream to open and no session to end
  @Get()
  @HttpCode(405)
  @ApiTokenScopes()
  openStream() {
    return METHOD_NOT_ALLOWED;
  }

  @Delete()
  @HttpCode(405)
  @ApiTokenScopes()
  endSession() {
    return METHOD_NOT_ALLOWED;
  }
}
