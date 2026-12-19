import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OmadaClient } from '../../src/omadaClient/index.js';
import { registerCreateDhcpReservationTool } from '../../src/tools/createDhcpReservation.js';
import * as loggerModule from '../../src/utils/logger.js';

describe('tools/createDhcpReservation', () => {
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
            createDhcpReservation: vi.fn(),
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

    it('registers the createDhcpReservation tool', () => {
        registerCreateDhcpReservationTool(mockServer, mockClient);
        expect(mockServer.registerTool).toHaveBeenCalledWith('createDhcpReservation', expect.any(Object), expect.any(Function));
    });

    it('calls the client with the parsed arguments', async () => {
        const mockData = { ok: true };
        (mockClient.createDhcpReservation as ReturnType<typeof vi.fn>).mockResolvedValue(mockData);
        registerCreateDhcpReservationTool(mockServer, mockClient);
        const result = await toolHandler({ mac: 'AA-BB-CC-DD-EE-FF', ip: '10.0.0.5' }, { sessionId: 'test-session' });
        expect(mockClient.createDhcpReservation).toHaveBeenCalledWith(
            'AA-BB-CC-DD-EE-FF',
            '10.0.0.5',
            undefined,
            undefined,
            undefined,
            undefined,
            undefined
        );
        expect(result).toEqual({
            content: [{ type: 'text', text: JSON.stringify(mockData, null, 2) }],
        });
    });

    it('passes siteId through', async () => {
        (mockClient.createDhcpReservation as ReturnType<typeof vi.fn>).mockResolvedValue({});
        registerCreateDhcpReservationTool(mockServer, mockClient);
        await toolHandler({ mac: 'AA-BB-CC-DD-EE-FF', ip: '10.0.0.5', siteId: 'test-site' }, { sessionId: 'test-session' });
        expect(mockClient.createDhcpReservation).toHaveBeenCalledWith(
            'AA-BB-CC-DD-EE-FF',
            '10.0.0.5',
            undefined,
            undefined,
            undefined,
            'test-site',
            undefined
        );
    });

    it('propagates client errors', async () => {
        (mockClient.createDhcpReservation as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('API error'));
        registerCreateDhcpReservationTool(mockServer, mockClient);
        await expect(toolHandler({ mac: 'AA-BB-CC-DD-EE-FF', ip: '10.0.0.5' }, { sessionId: 'test-session' })).rejects.toThrow('API error');
        expect(loggerModule.logger.error).toHaveBeenCalledWith('Tool failed', {
            tool: 'createDhcpReservation',
            sessionId: 'test-session',
            error: 'API error',
        });
    });
});
