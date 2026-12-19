import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OmadaClient } from '../../src/omadaClient/index.js';
import { registerGetSwitchPortsTool } from '../../src/tools/getSwitchPorts.js';
import * as loggerModule from '../../src/utils/logger.js';

describe('tools/getSwitchPorts', () => {
    let mockServer: McpServer;
    let mockClient: OmadaClient;
    let toolHandler: (args: unknown, extra: { sessionId?: string }) => Promise<unknown>;

    beforeEach(() => {
        mockServer = {
            registerTool: vi.fn((_name, _schema, handler) => {
                toolHandler = handler;
            }),
        } as unknown as McpServer;

        mockClient = {
            getSwitchPorts: vi.fn(),
        } as unknown as OmadaClient;

        vi.spyOn(loggerModule.logger, 'info').mockImplementation(() => {
            // Mock implementation
        });
        vi.spyOn(loggerModule.logger, 'error').mockImplementation(() => {
            // Mock implementation
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('registers the getSwitchPorts tool', () => {
        registerGetSwitchPortsTool(mockServer, mockClient);
        expect(mockServer.registerTool).toHaveBeenCalledWith('getSwitchPorts', expect.any(Object), expect.any(Function));
    });

    it('calls the client with the parsed arguments', async () => {
        const mockData = { ok: true };
        (mockClient.getSwitchPorts as ReturnType<typeof vi.fn>).mockResolvedValue(mockData);
        registerGetSwitchPortsTool(mockServer, mockClient);
        const result = await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF' }, { sessionId: 'test-session' });
        expect(mockClient.getSwitchPorts).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', undefined, undefined);
        expect(result).toEqual({
            content: [{ type: 'text', text: JSON.stringify(mockData, null, 2) }],
        });
    });

    it('passes siteId through', async () => {
        (mockClient.getSwitchPorts as ReturnType<typeof vi.fn>).mockResolvedValue({});
        registerGetSwitchPortsTool(mockServer, mockClient);
        await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', siteId: 'test-site' }, { sessionId: 'test-session' });
        expect(mockClient.getSwitchPorts).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 'test-site', undefined);
    });

    it('propagates client errors', async () => {
        (mockClient.getSwitchPorts as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('API error'));
        registerGetSwitchPortsTool(mockServer, mockClient);
        await expect(toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF' }, { sessionId: 'test-session' })).rejects.toThrow('API error');
        expect(loggerModule.logger.error).toHaveBeenCalledWith('Tool failed', {
            tool: 'getSwitchPorts',
            sessionId: 'test-session',
            error: 'API error',
        });
    });
});
