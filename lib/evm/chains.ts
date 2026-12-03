export interface EvmChain { id: number; name: string; rpc: string; explorer: string }

export const EVM_CHAINS: EvmChain[] = [
  { id: 1, name: 'Ethereum', rpc: 'https://ethereum-rpc.publicnode.com', explorer: 'https://etherscan.io' },
  { id: 8453, name: 'Base', rpc: 'https://base-rpc.publicnode.com', explorer: 'https://basescan.org' },
  { id: 56, name: 'BNB Chain', rpc: 'https://bsc-rpc.publicnode.com', explorer: 'https://bscscan.com' },
  { id: 42161, name: 'Arbitrum', rpc: 'https://arbitrum-one-rpc.publicnode.com', explorer: 'https://arbiscan.io' },
]

export const chainName = (id: number) => EVM_CHAINS.find((c) => c.id === id)?.name ?? `chain ${id}`
