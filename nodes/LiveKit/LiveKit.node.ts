import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	NodeConnectionType,
	NodeOperationError,
} from 'n8n-workflow';

// Helper functions
async function handleRoomOperations(execFunctions: IExecuteFunctions, serverUrl: string, apiKey: string, apiSecret: string, operation: string, itemIndex: number): Promise<any> {
	// Import LiveKit SDK dynamically
	let RoomServiceClient: any;
	try {
		const sdk = await import('livekit-server-sdk');
		RoomServiceClient = sdk.RoomServiceClient;
	} catch (error) {
		throw new NodeOperationError(
			execFunctions.getNode(),
			'LiveKit Server SDK is not installed. Please install it by running: npm install livekit-server-sdk',
		);
	}

	const roomService = new RoomServiceClient(serverUrl, apiKey, apiSecret);
	const roomName = execFunctions.getNodeParameter('roomName', itemIndex, '') as string;

	switch (operation) {
		case 'create':
			const maxParticipants = execFunctions.getNodeParameter('maxParticipants', itemIndex, 20) as number;
			const emptyTimeout = execFunctions.getNodeParameter('emptyTimeout', itemIndex, 600) as number;

			const room = await roomService.createRoom({
				name: roomName,
				maxParticipants,
				emptyTimeout,
			});
			return { room };

		case 'list':
			const rooms = await roomService.listRooms();
			return { rooms };

		case 'delete':
			await roomService.deleteRoom(roomName);
			return { success: true, message: `Room ${roomName} deleted successfully` };

		default:
			throw new NodeOperationError(execFunctions.getNode(), `Unknown room operation: ${operation}`);
	}
}

async function handleParticipantOperations(execFunctions: IExecuteFunctions, serverUrl: string, apiKey: string, apiSecret: string, operation: string, itemIndex: number): Promise<any> {
	// Import LiveKit SDK dynamically
	let RoomServiceClient: any;
	try {
		const sdk = await import('livekit-server-sdk');
		RoomServiceClient = sdk.RoomServiceClient;
	} catch (error) {
		throw new NodeOperationError(
			execFunctions.getNode(),
			'LiveKit Server SDK is not installed. Please install it by running: npm install livekit-server-sdk',
		);
	}

	const roomService = new RoomServiceClient(serverUrl, apiKey, apiSecret);
	const roomName = execFunctions.getNodeParameter('roomName', itemIndex, '') as string;
	const participantIdentity = execFunctions.getNodeParameter('participantIdentity', itemIndex, '') as string;

	switch (operation) {
		case 'list':
			const participants = await roomService.listParticipants(roomName);
			return { participants };

		case 'get':
			const participant = await roomService.getParticipant(roomName, participantIdentity);
			return { participant };

		case 'remove':
			await roomService.removeParticipant(roomName, participantIdentity);
			return { success: true, message: `Participant ${participantIdentity} removed successfully` };

		case 'update':
			const updateFields = execFunctions.getNodeParameter('updateFields', itemIndex, {}) as any;
			const updateData: any = {};

			if (updateFields.metadata !== undefined) {
				updateData.metadata = updateFields.metadata;
			}

			if (updateFields.canPublish !== undefined || updateFields.canSubscribe !== undefined || updateFields.canPublishData !== undefined) {
				updateData.permission = {
					canPublish: updateFields.canPublish,
					canSubscribe: updateFields.canSubscribe,
					canPublishData: updateFields.canPublishData,
				};
			}

			const updatedParticipant = await roomService.updateParticipant(roomName, participantIdentity, updateData.metadata, updateData.permission);
			return { participant: updatedParticipant };

		case 'move':
			const destinationRoom = execFunctions.getNodeParameter('destinationRoom', itemIndex, '') as string;
			await roomService.moveParticipant(roomName, participantIdentity, destinationRoom);
			return { success: true, message: `Participant ${participantIdentity} moved to ${destinationRoom}` };

		case 'muteTrack':
			const trackSid = execFunctions.getNodeParameter('trackSid', itemIndex, '') as string;
			const muted = execFunctions.getNodeParameter('muted', itemIndex, true) as boolean;
			await roomService.mutePublishedTrack(roomName, participantIdentity, trackSid, muted);
			return { success: true, message: `Track ${trackSid} ${muted ? 'muted' : 'unmuted'} successfully` };

		default:
			throw new NodeOperationError(execFunctions.getNode(), `Unknown participant operation: ${operation}`);
	}
}

async function handleTokenOperations(execFunctions: IExecuteFunctions, apiKey: string, apiSecret: string, operation: string, itemIndex: number): Promise<any> {
	switch (operation) {
		case 'generate':
			// Import LiveKit SDK dynamically
			let AccessToken: any;
			try {
				const sdk = await import('livekit-server-sdk');
				AccessToken = sdk.AccessToken;
			} catch (error) {
				throw new NodeOperationError(
					execFunctions.getNode(),
					'LiveKit Server SDK is not installed. Please install it by running: npm install livekit-server-sdk',
				);
			}

			const roomName = execFunctions.getNodeParameter('roomName', itemIndex, '') as string;
			const participantIdentity = execFunctions.getNodeParameter('participantIdentity', itemIndex, '') as string;
			const participantName = execFunctions.getNodeParameter('participantName', itemIndex, '') as string;
			const validityHours = execFunctions.getNodeParameter('validityHours', itemIndex, 1) as number;
			const tokenPermissions = execFunctions.getNodeParameter('tokenPermissions', itemIndex, {}) as any;

			const at = new AccessToken(apiKey, apiSecret, {
				identity: participantIdentity,
				name: participantName,
			});

			const videoGrant: any = {
				room: roomName,
				roomJoin: tokenPermissions.roomJoin !== undefined ? tokenPermissions.roomJoin : true,
				canPublish: tokenPermissions.canPublish !== undefined ? tokenPermissions.canPublish : true,
				canSubscribe: tokenPermissions.canSubscribe !== undefined ? tokenPermissions.canSubscribe : true,
				canPublishData: tokenPermissions.canPublishData !== undefined ? tokenPermissions.canPublishData : true,
			};

			at.addGrant(videoGrant);
			at.ttl = validityHours * 60 * 60; // Convert hours to seconds

			const token = await at.toJwt();
			return { 
				token,
				roomName,
				participantIdentity,
				participantName,
				validityHours,
				permissions: videoGrant
			};

		default:
			throw new NodeOperationError(execFunctions.getNode(), `Unknown token operation: ${operation}`);
	}
}

export class LiveKit implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'LiveKit',
		name: 'liveKit',
		icon: 'file:livekit.svg',
		group: ['communication'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Interact with LiveKit real-time communication platform',
		defaults: {
			name: 'LiveKit',
		},
		inputs: [NodeConnectionType.Main],
		outputs: [NodeConnectionType.Main],
		credentials: [
			{
				name: 'liveKitApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Room',
						value: 'room',
					},
					{
						name: 'Participant',
						value: 'participant',
					},
					{
						name: 'Token',
						value: 'token',
					},
				],
				default: 'room',
			},

			// Room Operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['room'],
					},
				},
				options: [
					{
						name: 'Create',
						value: 'create',
						description: 'Create a new room',
						action: 'Create a room',
					},
					{
						name: 'Delete',
						value: 'delete',
						description: 'Delete a room',
						action: 'Delete a room',
					},
					{
						name: 'List',
						value: 'list',
						description: 'List all rooms',
						action: 'List all rooms',
					},
				],
				default: 'create',
			},

			// Participant Operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['participant'],
					},
				},
				options: [
					{
						name: 'Get',
						value: 'get',
						description: 'Get participant information',
						action: 'Get a participant',
					},
					{
						name: 'List',
						value: 'list',
						description: 'List all participants in a room',
						action: 'List all participants',
					},
					{
						name: 'Remove',
						value: 'remove',
						description: 'Remove a participant from a room',
						action: 'Remove a participant',
					},
					{
						name: 'Update',
						value: 'update',
						description: 'Update participant permissions or metadata',
						action: 'Update a participant',
					},
					{
						name: 'Move',
						value: 'move',
						description: 'Move participant to another room',
						action: 'Move a participant',
					},
					{
						name: 'Mute Track',
						value: 'muteTrack',
						description: 'Mute or unmute a participant track',
						action: 'Mute a participant track',
					},
				],
				default: 'list',
			},

			// Token Operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['token'],
					},
				},
				options: [
					{
						name: 'Generate',
						value: 'generate',
						description: 'Generate an access token for joining a room',
						action: 'Generate an access token',
					},
				],
				default: 'generate',
			},

			// Room fields
			{
				displayName: 'Room Name',
				name: 'roomName',
				type: 'string',
				displayOptions: {
					show: {
						resource: ['room'],
						operation: ['create', 'delete'],
					},
				},
				default: '',
				placeholder: 'my-room',
				description: 'Name of the room',
			},
			{
				displayName: 'Room Name',
				name: 'roomName',
				type: 'string',
				displayOptions: {
					show: {
						resource: ['participant'],
					},
				},
				default: '',
				placeholder: 'my-room',
				description: 'Name of the room',
			},
			{
				displayName: 'Room Name',
				name: 'roomName',
				type: 'string',
				displayOptions: {
					show: {
						resource: ['token'],
						operation: ['generate'],
					},
				},
				default: '',
				placeholder: 'my-room',
				description: 'Name of the room for the token',
			},
			{
				displayName: 'Max Participants',
				name: 'maxParticipants',
				type: 'number',
				displayOptions: {
					show: {
						resource: ['room'],
						operation: ['create'],
					},
				},
				default: 20,
				description: 'Maximum number of participants allowed in the room',
			},
			{
				displayName: 'Empty Timeout (seconds)',
				name: 'emptyTimeout',
				type: 'number',
				displayOptions: {
					show: {
						resource: ['room'],
						operation: ['create'],
					},
				},
				default: 600,
				description: 'Time in seconds to wait before closing an empty room',
			},

			// Participant fields
			{
				displayName: 'Participant Identity',
				name: 'participantIdentity',
				type: 'string',
				displayOptions: {
					show: {
						resource: ['participant'],
						operation: ['get', 'remove', 'update', 'move', 'muteTrack'],
					},
				},
				default: '',
				placeholder: 'user-123',
				description: 'Unique identity of the participant',
			},
			{
				displayName: 'Participant Identity',
				name: 'participantIdentity',
				type: 'string',
				displayOptions: {
					show: {
						resource: ['token'],
						operation: ['generate'],
					},
				},
				default: '',
				placeholder: 'user-123',
				description: 'Unique identity for the participant token',
			},
			{
				displayName: 'Destination Room',
				name: 'destinationRoom',
				type: 'string',
				displayOptions: {
					show: {
						resource: ['participant'],
						operation: ['move'],
					},
				},
				default: '',
				placeholder: 'new-room',
				description: 'Name of the room to move the participant to',
			},
			{
				displayName: 'Track SID',
				name: 'trackSid',
				type: 'string',
				displayOptions: {
					show: {
						resource: ['participant'],
						operation: ['muteTrack'],
					},
				},
				default: '',
				placeholder: 'TR_123456',
				description: 'SID of the track to mute/unmute',
			},
			{
				displayName: 'Muted',
				name: 'muted',
				type: 'boolean',
				displayOptions: {
					show: {
						resource: ['participant'],
						operation: ['muteTrack'],
					},
				},
				default: true,
				description: 'Whether to mute or unmute the track',
			},

			// Update participant fields
			{
				displayName: 'Update Fields',
				name: 'updateFields',
				type: 'collection',
				displayOptions: {
					show: {
						resource: ['participant'],
						operation: ['update'],
					},
				},
				default: {},
				placeholder: 'Add Field',
				options: [
					{
						displayName: 'Metadata',
						name: 'metadata',
						type: 'string',
						default: '',
						description: 'JSON string of participant metadata',
					},
					{
						displayName: 'Can Publish',
						name: 'canPublish',
						type: 'boolean',
						default: true,
						description: 'Whether participant can publish tracks',
					},
					{
						displayName: 'Can Subscribe',
						name: 'canSubscribe',
						type: 'boolean',
						default: true,
						description: 'Whether participant can subscribe to tracks',
					},
					{
						displayName: 'Can Publish Data',
						name: 'canPublishData',
						type: 'boolean',
						default: true,
						description: 'Whether participant can publish data messages',
					},
				],
			},

			// Token fields
			{
				displayName: 'Participant Name',
				name: 'participantName',
				type: 'string',
				displayOptions: {
					show: {
						resource: ['token'],
						operation: ['generate'],
					},
				},
				default: '',
				placeholder: 'John Doe',
				description: 'Display name of the participant',
			},
			{
				displayName: 'Token Validity (hours)',
				name: 'validityHours',
				type: 'number',
				displayOptions: {
					show: {
						resource: ['token'],
						operation: ['generate'],
					},
				},
				default: 1,
				description: 'How many hours the token should be valid for',
			},
			{
				displayName: 'Token Permissions',
				name: 'tokenPermissions',
				type: 'collection',
				displayOptions: {
					show: {
						resource: ['token'],
						operation: ['generate'],
					},
				},
				default: {},
				placeholder: 'Add Permission',
				options: [
					{
						displayName: 'Can Publish',
						name: 'canPublish',
						type: 'boolean',
						default: true,
						description: 'Whether participant can publish tracks',
					},
					{
						displayName: 'Can Subscribe',
						name: 'canSubscribe',
						type: 'boolean',
						default: true,
						description: 'Whether participant can subscribe to tracks',
					},
					{
						displayName: 'Can Publish Data',
						name: 'canPublishData',
						type: 'boolean',
						default: true,
						description: 'Whether participant can publish data messages',
					},
					{
						displayName: 'Room Join',
						name: 'roomJoin',
						type: 'boolean',
						default: true,
						description: 'Whether participant can join the room',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const resource = this.getNodeParameter('resource', 0);
		const operation = this.getNodeParameter('operation', 0);

		// Get credentials
		const credentials = await this.getCredentials('liveKitApi');
		const serverUrl = credentials.serverUrl as string;
		const apiKey = credentials.apiKey as string;
		const apiSecret = credentials.apiSecret as string;

		const nodeInstance = this;

		for (let i = 0; i < items.length; i++) {
			try {
				let responseData: any;

				if (resource === 'room') {
					responseData = await handleRoomOperations(nodeInstance, serverUrl, apiKey, apiSecret, operation, i);
				} else if (resource === 'participant') {
					responseData = await handleParticipantOperations(nodeInstance, serverUrl, apiKey, apiSecret, operation, i);
				} else if (resource === 'token') {
					responseData = await handleTokenOperations(nodeInstance, apiKey, apiSecret, operation, i);
				}

				const executionData = this.helpers.constructExecutionMetaData(
					this.helpers.returnJsonArray(responseData),
					{ itemData: { item: i } },
				);

				returnData.push(...executionData);
			} catch (error) {
				if (this.continueOnFail()) {
					const executionData = this.helpers.constructExecutionMetaData(
						this.helpers.returnJsonArray({ error: error.message }),
						{ itemData: { item: i } },
					);
					returnData.push(...executionData);
					continue;
				}
				throw error;
			}
		}

		return [returnData];
	}
}