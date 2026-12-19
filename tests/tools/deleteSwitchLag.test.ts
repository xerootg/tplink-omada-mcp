import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OmadaClient } from '../../src/omadaClient/index.js';
import { registerDeleteSwitchLagTool } from '../../src/tools/deleteSwitchLag.js';
import * as loggerModule from '../../src/utils/logger.js';

describe('tools/deleteSwitchLag', () => {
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
            deleteSwitchLag: vi.fn(),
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

    it('registers the deleteSwitchLag tool', () => {
        registerDeleteSwitchLagTool(mockServer, mockClient);
        expect(mockServer.registerTool).toHaveBeenCalledWith('deleteSwitchLag', expect.any(Object), expect.any(Function));
    });

    it('calls the client with the parsed arguments', async () => {
        const mockData = { ok: true };
        (mockClient.deleteSwitchLag as ReturnType<typeof vi.fn>).mockResolvedValue(mockData);
        registerDeleteSwitchLagTool(mockServer, mockClient);
        const result = await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', lagId: 1 }, { sessionId: 'test-session' });
        expect(mockClient.deleteSwitchLag).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 1, undefined, undefined);
        expect(result).toEqual({
            content: [{ type: 'text', text: JSON.stringify(mockData, null, 2) }],
        });
    });

    it('passes siteId through', async () => {
        (mockClient.deleteSwitchLag as ReturnType<typeof vi.fn>).mockResolvedValue({});
        registerDeleteSwitchLagTool(mockServer, mockClient);
        await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', lagId: 1, siteId: 'test-site' }, { sessionId: 'test-session' });
        expect(mockClient.deleteSwitchLag).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 1, 'test-site', undefined);
    });

    it('propagates client errors', async () => {
        (mockClient.deleteSwitchLag as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('API error'));
        registerDeleteSwitchLagTool(mockServer, mockClient);
        await expect(toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', lagId: 1 }, { sessionId: 'test-session' })).rejects.toThrow('API error');
        expect(loggerModule.logger.error).toHaveBeenCalledWith('Tool failed', {
            tool: 'deleteSwitchLag',
            sessionId: 'test-session',
            error: 'API error',
        });
    });
});
