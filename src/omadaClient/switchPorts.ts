import type { CustomHeaders, OmadaApiResponse } from '../types/index.js';

import type { RequestHandler } from './request.js';
import type { SiteOperations } from './site.js';

/** One entry of the switch detail `portList` (configuration only, no live link state). */
export interface SwitchPortConfig {
    port: number;
    name?: string;
    profileId?: string;
    profileName?: string;
    profileOverrideEnable?: boolean;
    poeMode?: number;
    lagPort?: boolean;
    status?: number;
    [key: string]: unknown;
}

export interface SwitchPortsSummary {
    switchMac: string;
    portCount: number;
    /** Ports that currently belong to a LAG. Their status/profile cannot be changed individually. */
    lagMemberPorts: number[];
    /** Ports administratively disabled (`status` 0). */
    disabledPorts: number[];
    ports: SwitchPortConfig[];
    note: string;
}

/** LAG type values accepted by the controller. */
export const LAG_TYPES = { static: 1, lacp: 2, 'lacp-active': 3, 'lacp-passive': 4 } as const;
export type LagTypeName = keyof typeof LAG_TYPES;

/** Subset of `OswPortSettingOpenApiVO` accepted by `PATCH .../switches/{mac}/ports/{port}`. */
export interface SwitchPortSettings {
    name?: string;
    profileId?: string;
    /** Required by the controller; defaults to true because every other field is an override. */
    profileOverrideEnable?: boolean;
    /** The controller accepts these lower-case values only (the published spec shows upper case). */
    operation?: 'switching' | 'mirroring' | 'aggregating';
    lagSetting?: { lagId: number; ports: number[]; lagType: number };
    /** 0 auto, 1 10M, 2 100M, 3 1000M, 4 2.5G, 5 10G, 6 5G */
    linkSpeed?: number;
    /** 0 auto, 1 half, 2 full */
    duplex?: number;
    /** 0 off, 1 802.3at/af */
    poe?: number;
    eeeEnable?: boolean;
    flowControlEnable?: boolean;
    spanningTreeEnable?: boolean;
    loopbackDetectEnable?: boolean;
    portIsolationEnable?: boolean;
    lldpMedEnable?: boolean;
    [key: string]: unknown;
}

/** Subset of `OswStackMemberLagOpenApiVO` accepted by `PATCH .../switches/{mac}/lags/{lagId}`. */
export interface SwitchLagSettings {
    name?: string;
    profileId?: string;
    profileOverrideEnable?: boolean;
    linkSpeed?: number;
    duplex?: number;
    eeeEnable?: boolean;
    flowControlEnable?: boolean;
    spanningTreeEnable?: boolean;
    loopbackDetectEnable?: boolean;
    portIsolationEnable?: boolean;
    lldpMedEnable?: boolean;
    [key: string]: unknown;
}

export interface CreateSwitchLagResult {
    lagId: number;
    ports: number[];
    lagType: number;
    profileId: string;
    /** Always true on return; the call throws when the re-read does not show every port as a LAG member. */
    applied: true;
    response: unknown;
}

const MAX_CYCLE_SECONDS = 60;

export const LINK_STATE_NOTE =
    'The Omada OpenAPI exposes port configuration only. Live link state (up/down, negotiated speed, counters) is not available here; ' +
    'read it from the controller UI or from omada-exporter metrics in Prometheus (omada_port_link_status, omada_port_link_speed_mbps).';

function assertPort(port: number): void {
    if (!Number.isInteger(port) || port < 1) {
        throw new Error(`port must be a positive integer, got ${String(port)}`);
    }
}

function assertLagId(lagId: number): void {
    if (!Number.isInteger(lagId) || lagId < 1) {
        throw new Error(`lagId must be a positive integer, got ${String(lagId)}`);
    }
}

/**
 * Switch port and LAG operations.
 *
 * Routes verified against a 6.1.0 controller (2026-12): PUT ports/{port}/status, PATCH ports/{port}
 * (also the only way to create a LAG), PATCH and DELETE lags/{lagId}. The controller does not offer
 * a LAG list through the OpenAPI; membership is visible only as `lagPort` on each port.
 */
export class SwitchPortOperations {
    constructor(
        private readonly request: RequestHandler,
        private readonly site: SiteOperations,
        private readonly buildPath: (path: string) => string,
        private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    ) {}

    private switchPath(siteId: string | undefined, switchMac: string, suffix: string): string {
        if (!switchMac) {
            throw new Error('A switchMac must be provided.');
        }
        const resolvedSiteId = this.site.resolveSiteId(siteId);
        return this.buildPath(`/sites/${encodeURIComponent(resolvedSiteId)}/switches/${encodeURIComponent(switchMac)}${suffix}`);
    }

    private async readPorts(switchMac: string, siteId?: string, customHeaders?: CustomHeaders): Promise<SwitchPortConfig[]> {
        const response = await this.request.get<OmadaApiResponse<{ portList?: SwitchPortConfig[] }>>(
            this.switchPath(siteId, switchMac, ''),
            undefined,
            customHeaders
        );
        const detail = this.request.ensureSuccess(response);
        return detail?.portList ?? [];
    }

    /** Port configuration list with LAG membership and disabled ports summarised. */
    public async getSwitchPorts(switchMac: string, siteId?: string, customHeaders?: CustomHeaders): Promise<SwitchPortsSummary> {
        const ports = await this.readPorts(switchMac, siteId, customHeaders);
        return {
            switchMac,
            portCount: ports.length,
            lagMemberPorts: ports.filter((p) => p.lagPort === true).map((p) => p.port),
            disabledPorts: ports.filter((p) => p.status === 0).map((p) => p.port),
            ports,
            note: LINK_STATE_NOTE,
        };
    }

    /** Administratively enable or disable one port. Fails on LAG members (controller error -39738). */
    public async setSwitchPortStatus(
        switchMac: string,
        port: number,
        enabled: boolean,
        siteId?: string,
        customHeaders?: CustomHeaders
    ): Promise<unknown> {
        assertPort(port);
        const response = await this.request.put<OmadaApiResponse<unknown>>(
            this.switchPath(siteId, switchMac, `/ports/${port}/status`),
            { status: enabled ? 1 : 0 },
            customHeaders
        );
        return this.request.ensureSuccess(response);
    }

    /** Disable a port, wait, enable it again (forces the attached device to renegotiate / re-DHCP). */
    public async cycleSwitchPort(
        switchMac: string,
        port: number,
        downSeconds = 5,
        siteId?: string,
        customHeaders?: CustomHeaders
    ): Promise<{ port: number; downSeconds: number; down: unknown; up: unknown }> {
        assertPort(port);
        if (!Number.isFinite(downSeconds) || downSeconds < 0 || downSeconds > MAX_CYCLE_SECONDS) {
            throw new Error(`downSeconds must be between 0 and ${MAX_CYCLE_SECONDS}`);
        }
        const down = await this.setSwitchPortStatus(switchMac, port, false, siteId, customHeaders);
        await this.sleep(downSeconds * 1000);
        let up: unknown;
        try {
            up = await this.setSwitchPortStatus(switchMac, port, true, siteId, customHeaders);
        } catch (firstError) {
            // One retry; if that fails too, say loudly that the port is still down.
            try {
                up = await this.setSwitchPortStatus(switchMac, port, true, siteId, customHeaders);
            } catch (secondError) {
                const reason = secondError instanceof Error ? secondError.message : String(secondError);
                const first = firstError instanceof Error ? firstError.message : String(firstError);
                throw new Error(
                    `Port ${port} on ${switchMac} is still administratively DISABLED: re-enable failed twice (${first}; ${reason}). ` +
                        'Re-enable it with updateSitesSwitchesPortsStatus or in the controller UI.'
                );
            }
        }
        return { port, downSeconds, down, up };
    }

    /** Patch one port's configuration. `profileOverrideEnable` defaults to true. */
    public async updateSwitchPort(
        switchMac: string,
        port: number,
        settings: SwitchPortSettings,
        siteId?: string,
        customHeaders?: CustomHeaders
    ): Promise<unknown> {
        assertPort(port);
        if (!settings || Object.keys(settings).length === 0) {
            throw new Error('settings must contain at least one field to change.');
        }
        const body: SwitchPortSettings = { profileOverrideEnable: true, ...settings };
        if (typeof body.operation === 'string') {
            body.operation = body.operation.toLowerCase() as SwitchPortSettings['operation'];
        }
        const response = await this.request.patch<OmadaApiResponse<unknown>>(
            this.switchPath(siteId, switchMac, `/ports/${port}`),
            body,
            customHeaders
        );
        return this.request.ensureSuccess(response);
    }

    /**
     * Create a LAG by patching its first member port with `operation: aggregating`.
     * Without `profileOverrideEnable: true` the controller answers "Success" and changes nothing,
     * so it is always sent, and the result is verified by re-reading the port list.
     * The OpenAPI has no LAG list for standalone switches, so a free `lagId` cannot be checked up front;
     * a clash shows up as the post-check failing.
     */
    public async createSwitchLag(
        switchMac: string,
        lagId: number,
        ports: number[],
        lagType: number = LAG_TYPES['lacp-active'],
        profileId?: string,
        name?: string,
        siteId?: string,
        customHeaders?: CustomHeaders
    ): Promise<CreateSwitchLagResult> {
        assertLagId(lagId);
        const unique = [...new Set(ports)];
        if (unique.length < 2 || unique.length !== ports.length) {
            throw new Error('ports must list at least two distinct port numbers.');
        }
        for (const p of unique) {
            assertPort(p);
        }
        if (![1, 2, 3, 4].includes(lagType)) {
            throw new Error('lagType must be 1 (static), 2 (LACP), 3 (LACP-active) or 4 (LACP-passive).');
        }

        const current = await this.readPorts(switchMac, siteId, customHeaders);
        const alreadyInLag = unique.filter((p) => current.find((c) => c.port === p)?.lagPort === true);
        if (alreadyInLag.length > 0) {
            throw new Error(`ports ${alreadyInLag.join(', ')} already belong to a LAG; delete that LAG first (deleteSwitchLag).`);
        }
        const first = current.find((c) => c.port === unique[0]);
        const resolvedProfileId = profileId ?? first?.profileId;
        if (!resolvedProfileId) {
            throw new Error(`No profileId given and port ${unique[0]} has none; pass profileId explicitly (see getLanProfileList).`);
        }

        const response = await this.request.patch<OmadaApiResponse<unknown>>(
            this.switchPath(siteId, switchMac, `/ports/${unique[0]}`),
            {
                name: name ?? first?.name ?? `Port${unique[0]}`,
                profileId: resolvedProfileId,
                profileOverrideEnable: true,
                operation: 'aggregating',
                lagSetting: { lagId, ports: unique, lagType },
            },
            customHeaders
        );
        const result = this.request.ensureSuccess(response);

        const after = await this.readPorts(switchMac, siteId, customHeaders);
        const missing = unique.filter((p) => after.find((c) => c.port === p)?.lagPort !== true);
        if (missing.length > 0) {
            throw new Error(
                `Controller accepted the request but ports ${missing.join(', ')} do not show as LAG members afterwards. ` +
                    'Check the switch in the controller UI; the LAG id may already be in use.'
            );
        }
        return { lagId, ports: unique, lagType, profileId: resolvedProfileId, applied: true, response: result };
    }

    /** Patch a LAG's own settings (name, profile, speed...). Membership changes go through createSwitchLag/deleteSwitchLag. */
    public async updateSwitchLag(
        switchMac: string,
        lagId: number,
        settings: SwitchLagSettings,
        siteId?: string,
        customHeaders?: CustomHeaders
    ): Promise<unknown> {
        assertLagId(lagId);
        if (!settings || Object.keys(settings).length === 0) {
            throw new Error('settings must contain at least one field to change.');
        }
        const response = await this.request.patch<OmadaApiResponse<unknown>>(
            this.switchPath(siteId, switchMac, `/lags/${lagId}`),
            { profileOverrideEnable: true, ...settings },
            customHeaders
        );
        return this.request.ensureSuccess(response);
    }

    /**
     * Dissolve a LAG. Its member ports become ordinary ports again and keep their port-level profile.
     * Reads the port list before and after so the caller sees exactly which ports were freed.
     */
    public async deleteSwitchLag(
        switchMac: string,
        lagId: number,
        siteId?: string,
        customHeaders?: CustomHeaders
    ): Promise<{ lagId: number; freedPorts: number[]; remainingLagMemberPorts: number[]; response: unknown }> {
        assertLagId(lagId);
        const before = (await this.readPorts(switchMac, siteId, customHeaders)).filter((p) => p.lagPort === true).map((p) => p.port);
        if (before.length === 0) {
            throw new Error(`Switch ${switchMac} has no LAG member ports; nothing to delete.`);
        }
        const response = await this.request.delete<OmadaApiResponse<unknown>>(this.switchPath(siteId, switchMac, `/lags/${lagId}`), customHeaders);
        const result = this.request.ensureSuccess(response);
        const after = (await this.readPorts(switchMac, siteId, customHeaders)).filter((p) => p.lagPort === true).map((p) => p.port);
        const freedPorts = before.filter((p) => !after.includes(p));
        if (freedPorts.length === 0) {
            throw new Error(
                `Controller accepted DELETE lags/${lagId} but no port left a LAG. LAG ${lagId} probably does not exist on this switch; ` +
                    `LAG member ports are still ${after.join(', ')}.`
            );
        }
        return { lagId, freedPorts, remainingLagMemberPorts: after, response: result };
    }
}
