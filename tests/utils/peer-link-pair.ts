import type * as PeerLink from "#/src/net/peer-link.ts";

interface Endpoint {
  readonly link: PeerLink.PeerLink;
  readonly receive: (message: unknown) => void;
  readonly hangUp: () => void;
}

function createEndpoint(deliver: (message: unknown) => void): Endpoint {
  const messageHandlers: ((message: unknown) => void)[] = [];
  const closeHandlers: (() => void)[] = [];
  return {
    link: {
      send: (message) => {
        deliver(JSON.parse(JSON.stringify(message)));
      },
      onMessage: (handler) => messageHandlers.push(handler),
      onClose: (handler) => closeHandlers.push(handler),
      close: () => undefined,
    },
    receive(message) {
      for (const handler of messageHandlers) {
        handler(message);
      }
    },
    hangUp() {
      for (const handler of closeHandlers) {
        handler();
      }
    },
  };
}

export function createPeerLinkPair(): {
  readonly host: PeerLink.PeerLink;
  readonly guest: PeerLink.PeerLink;
  readonly injectIntoGuest: (message: unknown) => void;
} {
  const host: Endpoint = createEndpoint((message) => {
    guest.receive(message);
  });
  const guest: Endpoint = createEndpoint((message) => {
    host.receive(message);
  });
  return { host: host.link, guest: guest.link, injectIntoGuest: guest.receive };
}
