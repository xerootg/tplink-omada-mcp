import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OmadaClient } from '../../src/omadaClient/index.js';
import { registerCycleSwitchPortTool } from '../../src/tools/cycleSwitchPort.js';
import * as loggerModule from '../../src/utils/logger.js';

describe('tools/cycleSwitchPort', () => {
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
            cycleSwitchPort: vi.fn(),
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

    it('registers the cycleSwitchPort tool', () => {
        registerCycleSwitchPortTool(mockServer, mockClient);
        expect(mockServer.registerTool).toHaveBeenCalledWith('cycleSwitchPort', expect.any(Object), expect.any(Function));
    });

    it('calls the client with the parsed arguments', async () => {
        const mockData = { ok: true };
        (mockClient.cycleSwitchPort as ReturnType<typeof vi.fn>).mockResolvedValue(mockData);
        registerCycleSwitchPortTool(mockServer, mockClient);
        const result = await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', port: 5, downSeconds: 5 }, { sessionId: 'test-session' });
        expect(mockClient.cycleSwitchPort).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 5, 5, undefined, undefined);
        expect(result).toEqual({
            content: [{ type: 'text', text: JSON.stringify(mockData, null, 2) }],
        });
    });

    it('passes siteId through', async () => {
        (mockClient.cycleSwitchPort as ReturnType<typeof vi.fn>).mockResolvedValue({});
        registerCycleSwitchPortTool(mockServer, mockClient);
        await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', port: 5, downSeconds: 5, siteId: 'test-site' }, { sessionId: 'test-session' });
        expect(mockClient.cycleSwitchPort).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 5, 5, 'test-site', undefined);
    });

    it('propagates client errors', async () => {
        (mockClient.cycleSwitchPort as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('API error'));
        registerCycleSwitchPortTool(mockServer, mockClient);
        await expect(toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', port: 5, downSeconds: 5 }, { sessionId: 'test-session' })).rejects.toThrow(
            'API error'
        );
        expect(loggerModule.logger.error).toHaveBeenCalledWith('Tool failed', {
            tool: 'cycleSwitchPort',
            sessionId: 'test-session',
            error: 'API error',
        });
    });
});
