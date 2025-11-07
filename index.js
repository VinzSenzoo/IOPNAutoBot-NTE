import blessed from "blessed";
import figlet from "figlet";
import { ethers } from "ethers";
import fs from "fs";
import axios from "axios";
import { HttpsProxyAgent } from "https-proxy-agent";
import { SocksProxyAgent } from "socks-proxy-agent";

const RPC_URL = "https://testnet-rpc.iopn.tech";
const CONFIG_FILE = "config.json";
const isDebug = false;
const WOPN_CONTRACT_ADDRESS = "0xBc022C9dEb5AF250A526321d16Ef52E39b4DBD84";
const TOKENS = {
  OPNT: {
    address: "0x2aEc1Db9197Ff284011A6A1d0752AD03F5782B0d",
    fixedDigits: 0
  },
  tUSDT: {
    address: "0x3e01b4d892E0D0A219eF8BBe7e260a6bc8d9B31b",
    fixedDigits: 3
  },
  tBNB: {
    address: "0x92cF36713a5622351c9489D5556B90B321873607",
    fixedDigits: 6
  },
  WOPN: {
    address: "0xBc022C9dEb5AF250A526321d16Ef52E39b4DBD84",
    fixedDigits: 3
  }
};
const ROUTER_CONTRACT_ADDRESS = "0xB489bce5c9c9364da2D1D1Bc5CE4274F63141885";
const CONTRACT_ABI = [
  {
    "inputs": [
      { "internalType": "address", "name": "spender", "type": "address" },
      { "internalType": "uint256", "name": "value", "type": "uint256" }
    ],
    "name": "approve",
    "outputs": [
      { "internalType": "bool", "name": "", "type": "bool" }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      { "internalType": "address", "name": "account", "type": "address" }
    ],
    "name": "balanceOf",
    "outputs": [
      { "internalType": "uint256", "name": "", "type": "uint256" }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      { "internalType": "uint256", "name": "amountIn", "type": "uint256" },
      { "internalType": "address[]", "name": "path", "type": "address[]" }
    ],
    "name": "getAmountsOut",
    "outputs": [
      { "internalType": "uint256[]", "name": "amounts", "type": "uint256[]" }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      { "internalType": "uint256", "name": "amountOut", "type": "uint256" },
      { "internalType": "address[]", "name": "path", "type": "address[]" }
    ],
    "name": "getAmountsIn",
    "outputs": [
      { "internalType": "uint256[]", "name": "amounts", "type": "uint256[]" }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "wad",
        "type": "uint256"
      }
    ],
    "name": "withdraw",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
];

let walletInfo = {
  address: "N/A",
  balanceIOPN: "0.00",
  balanceOPNT: "0.00",
  balanceTUSDT: "0.00",
  balanceTBNB: "0.00",
  balanceWOPN: "0.00",
  activeAccount: "N/A",
  cycleCount: 0,
  nextCycle: "N/A"
};
let transactionLogs = [];
let activityRunning = false;
let isCycleRunning = false;
let shouldStop = false;
let dailyActivityInterval = null;
let privateKeys = [];
let proxies = [];
let selectedWalletIndex = 0;
let loadingSpinner = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const borderBlinkColors = ["cyan", "blue", "magenta", "red", "yellow", "green"];
let borderBlinkIndex = 0;
let blinkCounter = 0;
let spinnerIndex = 0;
let nonceTracker = {};
let hasLoggedSleepInterrupt = false;
let isHeaderRendered = false;
let activeProcesses = 0;

let dailyActivityConfig = {
  swapRepetitions: 1,
  minIopnSwapAmount: 0.1,
  maxIopnSwapAmount: 0.2,
  minOpntSwapAmount: 30,
  maxOpntSwapAmount: 60,
  minTusdtSwapAmount: 0.005,
  maxTusdtSwapAmount: 0.008,
  minTbnbSwapAmount: 0.000005,
  maxTbnbSwapAmount: 0.000008,
  minWopnSwapAmount: 0.1,
  maxWopnSwapAmount: 0.2
};

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const data = fs.readFileSync(CONFIG_FILE, "utf8");
      const config = JSON.parse(data);
      dailyActivityConfig.swapRepetitions = Number(config.swapRepetitions) || 1;
      dailyActivityConfig.minIopnSwapAmount = Number(config.minIopnSwapAmount) || 0.1;
      dailyActivityConfig.maxIopnSwapAmount = Number(config.maxIopnSwapAmount) || 0.2;
      dailyActivityConfig.minOpntSwapAmount = Number(config.minOpntSwapAmount) || 30;
      dailyActivityConfig.maxOpntSwapAmount = Number(config.maxOpntSwapAmount) || 60;
      dailyActivityConfig.minTusdtSwapAmount = Number(config.minTusdtSwapAmount) || 0.005;
      dailyActivityConfig.maxTusdtSwapAmount = Number(config.maxTusdtSwapAmount) || 0.008;
      dailyActivityConfig.minTbnbSwapAmount = Number(config.minTbnbSwapAmount) || 0.000005;
      dailyActivityConfig.maxTbnbSwapAmount = Number(config.maxTbnbSwapAmount) || 0.000008;
      dailyActivityConfig.minWopnSwapAmount = Number(config.minWopnSwapAmount) || 0.1;
      dailyActivityConfig.maxWopnSwapAmount = Number(config.maxWopnSwapAmount) || 0.2;
      addLog(`Loaded config Successfully`, "success");
    } else {
      addLog("No config file found, using default settings.", "info");
    }
  } catch (error) {
    addLog(`Failed to load config: ${error.message}, using default settings.`, "error");
  }
}

function saveConfig() {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(dailyActivityConfig, null, 2));
    addLog("Configuration saved successfully.", "success");
  } catch (error) {
    addLog(`Failed to save config: ${error.message}`, "error");
  }
}

process.on("unhandledRejection", (reason, promise) => {
  addLog(`Unhandled Rejection at: ${promise}, reason: ${reason}`, "error");
});

process.on("uncaughtException", (error) => {
  addLog(`Uncaught Exception: ${error.message}\n${error.stack}`, "error");
});

function getShortAddress(address) {
  return address ? address.slice(0, 6) + "..." + address.slice(-4) : "N/A";
}

function addLog(message, type = "info") {
  if (type === "debug" && !isDebug) return;
  const timestamp = new Date().toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta" });
  let coloredMessage;
  switch (type) {
    case "error":
      coloredMessage = `{red-fg}${message}{/red-fg}`;
      break;
    case "success":
      coloredMessage = `{green-fg}${message}{/green-fg}`;
      break;
    case "wait":
      coloredMessage = `{yellow-fg}${message}{/yellow-fg}`;
      break;
    case "tx":
      coloredMessage = `{magenta-fg}${message}{/magenta-fg}`;
      break;
    case "debug":
      coloredMessage = `{blue-fg}${message}{/blue-fg}`;
      break;
    default:
      coloredMessage = message;
  }
  transactionLogs.push(`{bright-cyan-fg}[{/bright-cyan-fg} {bold}{grey-fg}${timestamp}{/grey-fg}{/bold} {bright-cyan-fg}]{/bright-cyan-fg} {bold}${coloredMessage}{/bold}`);
  updateLogs();
}

function getShortHash(hash) {
  return hash.slice(0, 6) + "..." + hash.slice(-4);
}

function clearTransactionLogs() {
  transactionLogs = [];
  addLog("Transaction logs cleared.", "success");
  updateLogs();
}

async function sleep(ms) {
  if (shouldStop) {
    if (!hasLoggedSleepInterrupt) {
      addLog("Process stopped successfully.", "info");
      hasLoggedSleepInterrupt = true;
    }
    return;
  }
  activeProcesses++;
  try {
    await new Promise((resolve) => {
      const timeout = setTimeout(() => {
        resolve();
      }, ms);
      const checkStop = setInterval(() => {
        if (shouldStop) {
          clearTimeout(timeout);
          clearInterval(checkStop);
          if (!hasLoggedSleepInterrupt) {
            addLog("Process stopped successfully.", "info");
            hasLoggedSleepInterrupt = true;
          }
          resolve();
        }
      }, 100);
    });
  } finally {
    activeProcesses = Math.max(0, activeProcesses - 1);
  }
}

function loadPrivateKeys() {
  try {
    const data = fs.readFileSync("pk.txt", "utf8");
    privateKeys = data.split("\n").map(key => key.trim()).filter(key => key.match(/^(0x)?[0-9a-fA-F]{64}$/));
    if (privateKeys.length === 0) throw new Error("No valid private keys in pk.txt");
    addLog(`Loaded ${privateKeys.length} private keys from pk.txt`, "success");
  } catch (error) {
    addLog(`Failed to load private keys: ${error.message}`, "error");
    privateKeys = [];
  }
}

function loadProxies() {
  try {
    const data = fs.readFileSync("proxy.txt", "utf8");
    proxies = data.split("\n").map(proxy => proxy.trim()).filter(proxy => proxy);
    if (proxies.length === 0) throw new Error("No proxies found in proxy.txt");
    addLog(`Loaded ${proxies.length} proxies from proxy.txt`, "success");
  } catch (error) {
    addLog(`No proxy.txt found or failed to load, running without proxies: ${error.message}`, "warn");
    proxies = [];
  }
}

function createAgent(proxyUrl) {
  if (!proxyUrl) return null;
  if (proxyUrl.startsWith("socks")) {
    return new SocksProxyAgent(proxyUrl);
  } else {
    return new HttpsProxyAgent(proxyUrl);
  }
}

function getProviderWithProxy(proxyUrl, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const agent = createAgent(proxyUrl);
      const fetchOptions = agent ? { agent } : {};
      const provider = new ethers.JsonRpcProvider(RPC_URL, { chainId: 984, name: "IOPN Testnet" }, { fetchOptions });
      return provider;
    } catch (error) {
      addLog(`Attempt ${attempt}/${maxRetries} failed to initialize provider: ${error.message}`, "error");
      if (attempt < maxRetries) sleep(2000);
    }
  }
  try {
    addLog(`Proxy failed, falling back to direct connection`, "warn");
    const provider = new ethers.JsonRpcProvider(RPC_URL, { chainId: 984, name: "IOPN Testnet" });
    return provider;
  } catch (error) {
    addLog(`Fallback failed: ${error.message}`, "error");
    throw new Error("Failed to initialize provider after retries");
  }
}

async function updateWalletData() {
  const walletDataPromises = privateKeys.map(async (privateKey, i) => {
    try {
      const proxyUrl = proxies[i % proxies.length] || null;
      const provider = getProviderWithProxy(proxyUrl);
      const wallet = new ethers.Wallet(privateKey, provider);
      const iopnBalance = await provider.getBalance(wallet.address).catch(() => BigInt(0));
      const formattedIOPN = Number(ethers.formatEther(iopnBalance)).toFixed(4);
      let formattedOPNT = "0.0000";
      let formattedTUSDT = "0.0000";
      let formattedTBNB = "0.0000";
      let formattedWOPN = "0.0000";
      try {
        const opnt = await getTokenBalance(wallet, provider, TOKENS.OPNT.address);
        formattedOPNT = parseFloat(opnt).toFixed(4);
      } catch (e) {}
      try {
        const tusdt = await getTokenBalance(wallet, provider, TOKENS.tUSDT.address);
        formattedTUSDT = parseFloat(tusdt).toFixed(4);
      } catch (e) {}
      try {
        const tbnb = await getTokenBalance(wallet, provider, TOKENS.tBNB.address);
        formattedTBNB = parseFloat(tbnb).toFixed(4);
      } catch (e) {}
      try {
        const wopn = await getTokenBalance(wallet, provider, TOKENS.WOPN.address);
        formattedWOPN = parseFloat(wopn).toFixed(4);
      } catch (e) {}
      const formattedEntry = `${i === selectedWalletIndex ? "→ " : "  "}${getShortAddress(wallet.address)}   ${formattedIOPN.padEnd(8)}   ${formattedOPNT.padEnd(8)}   ${formattedTUSDT.padEnd(8)}   ${formattedTBNB.padEnd(8)}   ${formattedWOPN.padEnd(8)}`;
      if (i === selectedWalletIndex) {
        walletInfo.address = wallet.address;
        walletInfo.activeAccount = `Account ${i + 1}`;
        walletInfo.balanceIOPN = formattedIOPN;
      }
      return formattedEntry;
    } catch (error) {
      addLog(`Failed to fetch wallet data for account #${i + 1}: ${error.message}`, "error");
      return `${i === selectedWalletIndex ? "→ " : "  "}N/A 0.00 N/A N/A N/A N/A`;
    }
  });
  const walletData = await Promise.all(walletDataPromises);
  return walletData;
}

async function getNextNonce(provider, walletAddress) {
  if (shouldStop) {
    addLog("Nonce fetch stopped due to stop request.", "info");
    throw new Error("Process stopped");
  }
  try {
    const pendingNonce = await provider.getTransactionCount(walletAddress, "pending");
    const lastUsedNonce = nonceTracker[walletAddress] || pendingNonce - 1;
    const nextNonce = Math.max(pendingNonce, lastUsedNonce + 1);
    nonceTracker[walletAddress] = nextNonce;
    return nextNonce;
  } catch (error) {
    addLog(`Error fetching nonce for ${getShortAddress(walletAddress)}: ${error.message}`, "error");
    throw error;
  }
}

async function approveToken(wallet, provider, tokenAddress, spenderAddress, amount, tokenName) {
  try {
    const tokenContract = new ethers.Contract(tokenAddress, CONTRACT_ABI, wallet);
    const tx = await tokenContract.approve(spenderAddress, amount, {
      gasLimit: 100000,
      maxFeePerGas: ethers.parseUnits("1", "gwei"),
      maxPriorityFeePerGas: ethers.parseUnits("0.5", "gwei"),
      nonce: await getNextNonce(provider, wallet.address)
    });
    addLog(`Approve Transaction Sent. Hash: ${getShortHash(tx.hash)}`, "tx");
    await tx.wait();
    addLog(`Approved ${tokenName} Token Successfully. Hash: ${getShortHash(tx.hash)}`, "success");
  } catch (error) {
    addLog(`Failed to approve ${tokenName} token: ${error.reason || error.data || error.message}`, "error");
    throw error;
  }
}

async function performWrap(wallet, provider, amountInWei, amountStr) {
  try {
    const tx = await wallet.sendTransaction({
      to: WOPN_CONTRACT_ADDRESS,
      value: amountInWei,
      data: '0xd0e30db0',
      gasLimit: 300000,
      maxFeePerGas: ethers.parseUnits("1", "gwei"),
      maxPriorityFeePerGas: ethers.parseUnits("0.5", "gwei"),
      nonce: await getNextNonce(provider, wallet.address)
    });
    addLog(`Swap Transaction Sent , Hash: ${getShortHash(tx.hash)}`, "tx");
    const receipt = await tx.wait();
    if (receipt.status === 0) {
      addLog(`Swap ${amountStr} IOPN ➯ WOPN failed: Transaction reverted`, "error");
      throw new Error("Transaction reverted");
    }
    addLog(`Swapped ${amountStr} IOPN ➯ WOPN Successfully. Hash: ${getShortHash(tx.hash)}`, "success");
    await updateWallets();
    safeRender();

  } catch (error) {
    addLog(`Swap ${amountStr} IOPN ➯ WOPN failed: ${error.reason || error.data || error.message}`, "error");
    throw error;
  }
}

async function performUnwrap(wallet, provider, amountInWei, amountStr) {
  try {
    const abiCoder = ethers.AbiCoder.defaultAbiCoder();
    const data = '0x2e1a7d4d' + abiCoder.encode(['uint256'], [amountInWei]).slice(2);
    const tx = await wallet.sendTransaction({
      to: WOPN_CONTRACT_ADDRESS,
      data,
      gasLimit: 300000,
      maxFeePerGas: ethers.parseUnits("1", "gwei"),
      maxPriorityFeePerGas: ethers.parseUnits("0.5", "gwei"),
      nonce: await getNextNonce(provider, wallet.address)
    });
    addLog(`Swap Transaction Sent , Hash: ${getShortHash(tx.hash)}`, "tx");
    const receipt = await tx.wait();
    if (receipt.status === 0) {
      addLog(`Swap ${amountStr} WOPN ➯ IOPN failed: Transaction reverted`, "error");
      throw new Error("Transaction reverted");
    }
    addLog(`Swapped ${amountStr} WOPN ➯ IOPN Successfully. Hash: ${getShortHash(tx.hash)}`, "success");
    await updateWallets();
    safeRender();
  } catch (error) {
    addLog(`Swap ${amountStr} WOPN ➯ IOPN failed: ${error.reason || error.data || error.message}`, "error");
    throw error;
  }
}

async function performIopnToTokenSwap(wallet, provider, amountInWei, amountStr, tokenAddress, tokenName) {
  try {
    if (tokenName === 'WOPN') {
      await performWrap(wallet, provider, amountInWei, amountStr);
    } else {
      const abiCoder = ethers.AbiCoder.defaultAbiCoder();
      const path = [WOPN_CONTRACT_ADDRESS, tokenAddress];
      const deadline = Math.floor(Date.now() / 1000) + 60 * 20;
      const amountsOut = await new ethers.Contract(ROUTER_CONTRACT_ADDRESS, CONTRACT_ABI, provider).getAmountsOut(amountInWei, path);
      const amountOutMin = amountsOut[1] * BigInt(95) / BigInt(100);
      const data = '0xa24fefef' + abiCoder.encode(
        ['uint256', 'address[]', 'address', 'uint256'],
        [amountOutMin, path, wallet.address, deadline]
      ).slice(2);
      const tx = await wallet.sendTransaction({
        to: ROUTER_CONTRACT_ADDRESS,
        data,
        value: amountInWei,
        gasLimit: 300000,
        maxFeePerGas: ethers.parseUnits("1", "gwei"),
        maxPriorityFeePerGas: ethers.parseUnits("0.5", "gwei"),
        nonce: await getNextNonce(provider, wallet.address)
      });
      addLog(`Swap Transaction Sent , Hash: ${getShortHash(tx.hash)}`, "tx");
      const receipt = await tx.wait();
      if (receipt.status === 0) {
        addLog(`Swap ${amountStr} IOPN ➯ ${tokenName} failed: Transaction reverted`, "error");
        throw new Error("Transaction reverted");
      }
      addLog(`Swapped ${amountStr} IOPN ➯ ${tokenName} Successfully. Hash: ${getShortHash(tx.hash)}`, "success");
    }
    await updateWallets();
    safeRender();
  } catch (error) {
    addLog(`Swap ${amountStr} IOPN ➯ ${tokenName} failed: ${error.reason || error.data || error.message}`, "error");
  }
}

async function performTokenToIopnSwap(wallet, provider, amountInWei, amountStr, tokenAddress, tokenName) {
  try {
    if (tokenName === 'WOPN') {
      await performUnwrap(wallet, provider, amountInWei, amountStr);
    } else {
      const abiCoder = ethers.AbiCoder.defaultAbiCoder();
      const path = [tokenAddress, WOPN_CONTRACT_ADDRESS];
      const deadline = Math.floor(Date.now() / 1000) + 60 * 20;
      const amountsOut = await new ethers.Contract(ROUTER_CONTRACT_ADDRESS, CONTRACT_ABI, provider).getAmountsOut(amountInWei, path);
      const amountOutMin = amountsOut[1] * BigInt(95) / BigInt(100);
      await approveToken(wallet, provider, tokenAddress, ROUTER_CONTRACT_ADDRESS, amountInWei, tokenName);
      const data = '0xe0f44df2' + abiCoder.encode(
        ['uint256', 'uint256', 'address[]', 'address', 'uint256'],
        [amountInWei, amountOutMin, path, wallet.address, deadline]
      ).slice(2);
      const tx = await wallet.sendTransaction({
        to: ROUTER_CONTRACT_ADDRESS,
        data,
        gasLimit: 300000,
        maxFeePerGas: ethers.parseUnits("1", "gwei"),
        maxPriorityFeePerGas: ethers.parseUnits("0.5", "gwei"),
        nonce: await getNextNonce(provider, wallet.address)
      });
      addLog(`Swap Transaction Sent , Hash: ${getShortHash(tx.hash)}`, "tx");
      const receipt = await tx.wait();
      if (receipt.status === 0) {
        addLog(`Swap ${amountStr} ${tokenName} ➯ IOPN failed: Transaction reverted`, "error");
        throw new Error("Transaction reverted");
      }
      addLog(`Swapped ${amountStr} ${tokenName} ➯ IOPN Successfully. Hash: ${getShortHash(tx.hash)}`, "success");
    }
    await updateWallets();
    safeRender();
  } catch (error) {
    addLog(`Swap ${amountStr} ${tokenName} ➯ IOPN failed: ${error.reason || error.data || error.message}`, "error");
  }
}

async function getTokenBalance(wallet, provider, tokenAddress) {
  try {
    const tokenContract = new ethers.Contract(tokenAddress, CONTRACT_ABI, provider);
    const balance = await tokenContract.balanceOf(wallet.address);
    return ethers.formatEther(balance);
  } catch (error) {
    addLog(`Failed to get balance for ${tokenAddress}: ${error.message}`, "error");
    return "0";
  }
}

async function runDailyActivity() {
  if (privateKeys.length === 0) {
    addLog("No valid private keys found.", "error");
    return;
  }
  addLog(`Starting daily activity for all accounts. Auto Swap: ${dailyActivityConfig.swapRepetitions}`, "info");
  activityRunning = true;
  isCycleRunning = true;
  shouldStop = false;
  hasLoggedSleepInterrupt = false;
  activeProcesses = Math.max(0, activeProcesses);
  updateMenu();
  try {
    for (let accountIndex = 0; accountIndex < privateKeys.length && !shouldStop; accountIndex++) {
      try {
        addLog(`Starting processing for account ${accountIndex + 1}`, "info");
        selectedWalletIndex = accountIndex;
        const proxyUrl = proxies[accountIndex % proxies.length] || null;
        let provider;
        addLog(`Account ${accountIndex + 1}: Using Proxy ${proxyUrl || "none"}...`, "info");
        try {
          provider = getProviderWithProxy(proxyUrl);
          await provider.getNetwork();
          addLog(`Provider connection verified for account ${accountIndex + 1}`, "info");
        } catch (error) {
          addLog(`Failed to connect to provider for account ${accountIndex + 1}: ${error.message}`, "error");
          continue;
        }
        const wallet = new ethers.Wallet(privateKeys[accountIndex], provider);
        addLog(`Processing account ${accountIndex + 1}: ${getShortAddress(wallet.address)}`, "info");

        if (!shouldStop) {
          addLog(`Account ${accountIndex + 1}: Starting Auto Swap ${dailyActivityConfig.swapRepetitions} times.`, "info");
          let successfulSwaps = 0;
          for (let i = 0; i < dailyActivityConfig.swapRepetitions && !shouldStop; i++) {
            let errorOccurred = false;
            try {
              const tokenKeys = Object.keys(TOKENS);
              const tokenKey = tokenKeys[Math.floor(Math.random() * tokenKeys.length)];
              const tokenInfo = TOKENS[tokenKey];
              const isIopnToToken = Math.random() < 0.5;
              const configKey = isIopnToToken ? 'Iopn' : tokenKey.charAt(0).toUpperCase() + tokenKey.slice(1).toLowerCase();
              const minAmount = dailyActivityConfig[`min${configKey}SwapAmount`];
              const maxAmount = dailyActivityConfig[`max${configKey}SwapAmount`];
              let amount;
              let amountStr;
              if (isIopnToToken) {
                amount = Math.random() * (maxAmount - minAmount) + minAmount;
                amountStr = amount.toFixed(3);
              } else {
                if (tokenInfo.fixedDigits === 0) {
                  amount = Math.floor(Math.random() * (maxAmount - minAmount + 1)) + minAmount;
                  amountStr = amount.toString();
                } else {
                  amount = Math.random() * (maxAmount - minAmount) + minAmount;
                  amountStr = amount.toFixed(tokenInfo.fixedDigits);
                }
              }
              if (isNaN(amount) || amount <= 0) {
                throw new Error("Invalid swap amount generated");
              }
              const amountInWei = ethers.parseUnits(amountStr, 18);
              const fromToken = isIopnToToken ? 'IOPN' : tokenKey;
              const toToken = isIopnToToken ? tokenKey : 'IOPN';
              addLog(`Account ${accountIndex + 1}: Swapping ${amountStr} ${fromToken} ➯ ${toToken}...`, "info");
              if (isIopnToToken) {
                const iopnBalance = await provider.getBalance(wallet.address);
                if (iopnBalance < amountInWei) {
                  addLog(`Account ${accountIndex + 1}: Insufficient IOPN balance for swap (${ethers.formatEther(iopnBalance)} IOPN)`, "error");
                  throw new Error("Insufficient balance");
                }
                await performIopnToTokenSwap(wallet, provider, amountInWei, amountStr, tokenInfo.address, tokenKey);
              } else {
                const tokenBalance = await getTokenBalance(wallet, provider, tokenInfo.address);
                if (parseFloat(tokenBalance) < amount) {
                  addLog(`Account ${accountIndex + 1}: Insufficient ${tokenKey} balance for swap (${tokenBalance} ${tokenKey})`, "error");
                  throw new Error("Insufficient balance");
                }
                await performTokenToIopnSwap(wallet, provider, amountInWei, amountStr, tokenInfo.address, tokenKey);
              }
              successfulSwaps++;
            } catch (error) {
              addLog(`Swap ${i + 1} for account ${accountIndex + 1} failed: ${error.message}`, "error");
              errorOccurred = true;
            } finally {
              if (!errorOccurred && i < dailyActivityConfig.swapRepetitions - 1 && !shouldStop) {
                const randomDelay = Math.floor(Math.random() * (30000 - 15000 + 1)) + 15000;
                addLog(`Account ${accountIndex + 1}: Waiting ${Math.floor(randomDelay / 1000)} seconds before next swap...`, "wait");
                await sleep(randomDelay);
              }
            }
          }
          addLog(`Account ${accountIndex + 1}: Completed ${successfulSwaps} successful swaps.`, "success");
        }

        if (accountIndex < privateKeys.length - 1 && !shouldStop) {
          addLog(`Waiting 30 seconds before next account...`, "wait");
          await sleep(30000);
        }
      } catch (error) {
        addLog(`Processing for account ${accountIndex + 1} failed: ${error.message}. Continuing to next account.`, "error");
      }
    }
    if (!shouldStop && activeProcesses <= 0) {
      addLog("All accounts processed. Waiting 24 hours for next cycle.", "success");
      dailyActivityInterval = setTimeout(runDailyActivity, 24 * 60 * 60 * 1000);
    }
  } catch (error) {
    addLog(`Unexpected error in daily activity: ${error.message}. Attempting to continue.`, "error");
  } finally {
    if (shouldStop) {
      const stopCheckInterval = setInterval(() => {
        if (activeProcesses <= 0) {
          clearInterval(stopCheckInterval);
          activityRunning = false;
          isCycleRunning = false;
          shouldStop = false;
          hasLoggedSleepInterrupt = false;
          activeProcesses = 0;
          addLog(`Daily activity stopped successfully.`, "success");
          updateMenu();
          updateStatus();
          safeRender();
        } else {
          addLog(`Waiting for ${activeProcesses} process to complete...`, "info");
        }
      }, 1000);
    } else {
      activityRunning = false;
      isCycleRunning = activeProcesses > 0 || dailyActivityInterval !== null;
      updateMenu();
      updateStatus();
      safeRender();
    }
    nonceTracker = {};
  }
}

const screen = blessed.screen({
  smartCSR: true,
  title: "IOPN TESTNET AUTO BOT",
  autoPadding: true,
  fullUnicode: true,
  mouse: true,
  ignoreLocked: ["C-c", "q", "escape"]
});

const headerBox = blessed.box({
  top: 0,
  left: "center",
  width: "100%",
  height: 6,
  tags: true,
  style: { fg: "yellow", bg: "default" }
});

const statusBox = blessed.box({
  left: 0,
  top: 6,
  width: "100%",
  height: 3,
  tags: true,
  border: { type: "line", fg: "cyan" },
  style: { fg: "white", bg: "default", border: { fg: "cyan" } },
  content: "Status: Initializing...",
  padding: { left: 1, right: 1, top: 0, bottom: 0 },
  label: " Status ",
  wrap: true
});

const walletBox = blessed.list({
  label: " Wallet Information ",
  top: 9,
  left: 0,
  width: "40%",
  height: "35%",
  border: { type: "line", fg: "cyan" },
  style: { border: { fg: "cyan" }, fg: "white", bg: "default", item: { fg: "white" } },
  scrollable: true,
  scrollbar: { bg: "cyan", fg: "black" },
  padding: { left: 1, right: 1, top: 0, bottom: 0 },
  tags: true,
  keys: true,
  vi: true,
  mouse: true,
  content: "Loading wallet data..."
});

const logBox = blessed.log({
  label: " Transaction Logs ",
  top: 9,
  left: "41%",
  width: "60%",
  height: "100%-9",
  border: { type: "line" },
  scrollable: true,
  alwaysScroll: true,
  mouse: true,
  keys: true,
  vi: true,
  tags: true,
  scrollbar: { ch: " ", inverse: true, style: { bg: "cyan" } },
  content: "",
  style: { border: { fg: "magenta" }, bg: "default" },
  padding: { left: 1, right: 1, top: 0, bottom: 0 },
  wrap: true
});

const menuBox = blessed.list({
  label: " Menu ",
  top: "44%",
  left: 0,
  width: "40%",
  height: "56%",
  keys: true,
  vi: true,
  mouse: true,
  border: { type: "line" },
  style: { fg: "white", bg: "default", border: { fg: "red" }, selected: { bg: "magenta", fg: "black" }, item: { fg: "white" } },
  items: isCycleRunning
    ? ["Stop Activity", "Set Manual Config", "Clear Logs", "Refresh", "Exit"]
    : ["Start Auto Daily Activity", "Set Manual Config", "Clear Logs", "Refresh", "Exit"],
  padding: { left: 1, top: 1 }
});

const dailyActivitySubMenu = blessed.list({
  label: " Manual Config Options ",
  top: "44%",
  left: 0,
  width: "40%",
  height: "56%",
  keys: true,
  vi: true,
  mouse: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "blue" },
    selected: { bg: "blue", fg: "black" },
    item: { fg: "white" }
  },
  items: ["Set Swap Config", "Set IOPN Swap Amount Config", "Set OPNT Swap Amount Config", "Set tUSDT Swap Amount Config", "Set tBNB Swap Amount Config", "Set WOPN Swap Amount Config", "Back to Main Menu"],
  padding: { left: 1, top: 1 },
  hidden: true
});

const swapRepetitionsForm = blessed.form({
  label: " Enter Swap Repetitions ",
  top: "center",
  left: "center",
  width: "30%",
  height: "30%",
  keys: true,
  mouse: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "blue" }
  },
  padding: { left: 1, top: 1 },
  hidden: true
});

const swapRepetitionsInput = blessed.textbox({
  parent: swapRepetitionsForm,
  top: 1,
  left: 1,
  width: "90%",
  height: 3,
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const swapRepetitionsSubmitButton = blessed.button({
  parent: swapRepetitionsForm,
  top: 5,
  left: "center",
  width: 10,
  height: 3,
  content: "Submit",
  align: "center",
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "blue",
    border: { fg: "white" },
    hover: { bg: "green" },
    focus: { bg: "green" }
  }
});

const iopnSwapAmountConfigForm = blessed.form({
  label: " Set IOPN Swap Amount Config ",
  top: "center",
  left: "center",
  width: "30%",
  height: "50%",
  keys: true,
  mouse: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "blue" }
  },
  padding: { left: 1, top: 1 },
  hidden: true
});

const minIopnSwapAmountInput = blessed.textbox({
  parent: iopnSwapAmountConfigForm,
  top: 1,
  left: 1,
  width: "90%",
  height: 3,
  label: "Min IOPN Swap Amount",
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const maxIopnSwapAmountInput = blessed.textbox({
  parent: iopnSwapAmountConfigForm,
  top: 5,
  left: 1,
  width: "90%",
  height: 3,
  label: "Max IOPN Swap Amount",
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const iopnSwapAmountSubmitButton = blessed.button({
  parent: iopnSwapAmountConfigForm,
  top: 9,
  left: "center",
  width: 10,
  height: 3,
  content: "Submit",
  align: "center",
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "blue",
    border: { fg: "white" },
    hover: { bg: "green" },
    focus: { bg: "green" }
  }
});

const opntSwapAmountConfigForm = blessed.form({
  label: " Set OPNT Swap Amount Config ",
  top: "center",
  left: "center",
  width: "30%",
  height: "50%",
  keys: true,
  mouse: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "blue" }
  },
  padding: { left: 1, top: 1 },
  hidden: true
});

const minOpntSwapAmountInput = blessed.textbox({
  parent: opntSwapAmountConfigForm,
  top: 1,
  left: 1,
  width: "90%",
  height: 3,
  label: "Min OPNT Swap Amount",
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const maxOpntSwapAmountInput = blessed.textbox({
  parent: opntSwapAmountConfigForm,
  top: 5,
  left: 1,
  width: "90%",
  height: 3,
  label: "Max OPNT Swap Amount",
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const opntSwapAmountSubmitButton = blessed.button({
  parent: opntSwapAmountConfigForm,
  top: 9,
  left: "center",
  width: 10,
  height: 3,
  content: "Submit",
  align: "center",
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "blue",
    border: { fg: "white" },
    hover: { bg: "green" },
    focus: { bg: "green" }
  }
});

const tusdtSwapAmountConfigForm = blessed.form({
  label: " Set tUSDT Swap Amount Config ",
  top: "center",
  left: "center",
  width: "30%",
  height: "50%",
  keys: true,
  mouse: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "blue" }
  },
  padding: { left: 1, top: 1 },
  hidden: true
});

const minTusdtSwapAmountInput = blessed.textbox({
  parent: tusdtSwapAmountConfigForm,
  top: 1,
  left: 1,
  width: "90%",
  height: 3,
  label: "Min tUSDT Swap Amount",
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const maxTusdtSwapAmountInput = blessed.textbox({
  parent: tusdtSwapAmountConfigForm,
  top: 5,
  left: 1,
  width: "90%",
  height: 3,
  label: "Max tUSDT Swap Amount",
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const tusdtSwapAmountSubmitButton = blessed.button({
  parent: tusdtSwapAmountConfigForm,
  top: 9,
  left: "center",
  width: 10,
  height: 3,
  content: "Submit",
  align: "center",
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "blue",
    border: { fg: "white" },
    hover: { bg: "green" },
    focus: { bg: "green" }
  }
});

const tbnbSwapAmountConfigForm = blessed.form({
  label: " Set tBNB Swap Amount Config ",
  top: "center",
  left: "center",
  width: "30%",
  height: "50%",
  keys: true,
  mouse: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "blue" }
  },
  padding: { left: 1, top: 1 },
  hidden: true
});

const minTbnbSwapAmountInput = blessed.textbox({
  parent: tbnbSwapAmountConfigForm,
  top: 1,
  left: 1,
  width: "90%",
  height: 3,
  label: "Min tBNB Swap Amount",
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const maxTbnbSwapAmountInput = blessed.textbox({
  parent: tbnbSwapAmountConfigForm,
  top: 5,
  left: 1,
  width: "90%",
  height: 3,
  label: "Max tBNB Swap Amount",
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const tbnbSwapAmountSubmitButton = blessed.button({
  parent: tbnbSwapAmountConfigForm,
  top: 9,
  left: "center",
  width: 10,
  height: 3,
  content: "Submit",
  align: "center",
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "blue",
    border: { fg: "white" },
    hover: { bg: "green" },
    focus: { bg: "green" }
  }
});

const wopnSwapAmountConfigForm = blessed.form({
  label: " Set WOPN Swap Amount Config ",
  top: "center",
  left: "center",
  width: "30%",
  height: "50%",
  keys: true,
  mouse: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "blue" }
  },
  padding: { left: 1, top: 1 },
  hidden: true
});

const minWopnSwapAmountInput = blessed.textbox({
  parent: wopnSwapAmountConfigForm,
  top: 1,
  left: 1,
  width: "90%",
  height: 3,
  label: "Min WOPN Swap Amount",
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const maxWopnSwapAmountInput = blessed.textbox({
  parent: wopnSwapAmountConfigForm,
  top: 5,
  left: 1,
  width: "90%",
  height: 3,
  label: "Max WOPN Swap Amount",
  inputOnFocus: true,
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "default",
    border: { fg: "white" },
    focus: { border: { fg: "green" } }
  }
});

const wopnSwapAmountSubmitButton = blessed.button({
  parent: wopnSwapAmountConfigForm,
  top: 9,
  left: "center",
  width: 10,
  height: 3,
  content: "Submit",
  align: "center",
  border: { type: "line" },
  style: {
    fg: "white",
    bg: "blue",
    border: { fg: "white" },
    hover: { bg: "green" },
    focus: { bg: "green" }
  }
});

screen.append(headerBox);
screen.append(statusBox);
screen.append(walletBox);
screen.append(logBox);
screen.append(menuBox);
screen.append(dailyActivitySubMenu);
screen.append(swapRepetitionsForm);
screen.append(iopnSwapAmountConfigForm);
screen.append(opntSwapAmountConfigForm);
screen.append(tusdtSwapAmountConfigForm);
screen.append(tbnbSwapAmountConfigForm);
screen.append(wopnSwapAmountConfigForm);

if (!global.__neuraHandlersAttached) {
  global.__neuraHandlersAttached = true;

  function safeRemoveListeners(el, ev) {
    if (!el) return;
    if (typeof el.removeAllListeners === "function") {
      try { el.removeAllListeners(ev); } catch (e) {}
    } else if (typeof el.off === "function") {
      try { el.off(ev); } catch (e) {}
    }
  }

  function makeDebouncedHandler(fn, delay = 400) {
    let timer = null;
    return (...args) => {
      if (timer) return;
      try { fn(...args); } catch(e){}
      timer = setTimeout(() => { timer = null; }, delay);
    };
  }

  try {
    safeRemoveListeners(swapRepetitionsSubmitButton, "press");
    safeRemoveListeners(swapRepetitionsSubmitButton, "click");
    const handleSwapRepSubmit = makeDebouncedHandler(() => {
      try { if (swapRepetitionsForm && typeof swapRepetitionsForm.submit === "function") swapRepetitionsForm.submit(); } catch(e){}
      try { screen.render(); } catch(e){}
    }, 400);
    swapRepetitionsSubmitButton.on("press", handleSwapRepSubmit);
    swapRepetitionsSubmitButton.on("click", () => { try { screen.focusPush(swapRepetitionsSubmitButton); } catch(e){}; handleSwapRepSubmit(); });
  } catch(e){}

  try {
    safeRemoveListeners(iopnSwapAmountSubmitButton, "press");
    safeRemoveListeners(iopnSwapAmountSubmitButton, "click");
    const handleIopnSwapAmountSubmit = makeDebouncedHandler(() => {
      try { if (iopnSwapAmountConfigForm && typeof iopnSwapAmountConfigForm.submit === "function") iopnSwapAmountConfigForm.submit(); } catch(e){}
      try { screen.render(); } catch(e){}
    }, 400);
    iopnSwapAmountSubmitButton.on("press", handleIopnSwapAmountSubmit);
    iopnSwapAmountSubmitButton.on("click", () => { try { screen.focusPush(iopnSwapAmountSubmitButton); } catch(e){}; handleIopnSwapAmountSubmit(); });
  } catch(e){}

  try {
    safeRemoveListeners(opntSwapAmountSubmitButton, "press");
    safeRemoveListeners(opntSwapAmountSubmitButton, "click");
    const handleOpntSwapAmountSubmit = makeDebouncedHandler(() => {
      try { if (opntSwapAmountConfigForm && typeof opntSwapAmountConfigForm.submit === "function") opntSwapAmountConfigForm.submit(); } catch(e){}
      try { screen.render(); } catch(e){}
    }, 400);
    opntSwapAmountSubmitButton.on("press", handleOpntSwapAmountSubmit);
    opntSwapAmountSubmitButton.on("click", () => { try { screen.focusPush(opntSwapAmountSubmitButton); } catch(e){}; handleOpntSwapAmountSubmit(); });
  } catch(e){}

  try {
    safeRemoveListeners(tusdtSwapAmountSubmitButton, "press");
    safeRemoveListeners(tusdtSwapAmountSubmitButton, "click");
    const handleTusdtSwapAmountSubmit = makeDebouncedHandler(() => {
      try { if (tusdtSwapAmountConfigForm && typeof tusdtSwapAmountConfigForm.submit === "function") tusdtSwapAmountConfigForm.submit(); } catch(e){}
      try { screen.render(); } catch(e){}
    }, 400);
    tusdtSwapAmountSubmitButton.on("press", handleTusdtSwapAmountSubmit);
    tusdtSwapAmountSubmitButton.on("click", () => { try { screen.focusPush(tusdtSwapAmountSubmitButton); } catch(e){}; handleTusdtSwapAmountSubmit(); });
  } catch(e){}

  try {
    safeRemoveListeners(tbnbSwapAmountSubmitButton, "press");
    safeRemoveListeners(tbnbSwapAmountSubmitButton, "click");
    const handleTbnbSwapAmountSubmit = makeDebouncedHandler(() => {
      try { if (tbnbSwapAmountConfigForm && typeof tbnbSwapAmountConfigForm.submit === "function") tbnbSwapAmountConfigForm.submit(); } catch(e){}
      try { screen.render(); } catch(e){}
    }, 400);
    tbnbSwapAmountSubmitButton.on("press", handleTbnbSwapAmountSubmit);
    tbnbSwapAmountSubmitButton.on("click", () => { try { screen.focusPush(tbnbSwapAmountSubmitButton); } catch(e){}; handleTbnbSwapAmountSubmit(); });
  } catch(e){}

  try {
    safeRemoveListeners(wopnSwapAmountSubmitButton, "press");
    safeRemoveListeners(wopnSwapAmountSubmitButton, "click");
    const handleWopnSwapAmountSubmit = makeDebouncedHandler(() => {
      try { if (wopnSwapAmountConfigForm && typeof wopnSwapAmountConfigForm.submit === "function") wopnSwapAmountConfigForm.submit(); } catch(e){}
      try { screen.render(); } catch(e){}
    }, 400);
    wopnSwapAmountSubmitButton.on("press", handleWopnSwapAmountSubmit);
    wopnSwapAmountSubmitButton.on("click", () => { try { screen.focusPush(wopnSwapAmountSubmitButton); } catch(e){}; handleWopnSwapAmountSubmit(); });
  } catch(e){}
}

let renderQueue = [];
let isRendering = false;
function safeRender() {
  renderQueue.push(true);
  if (isRendering) return;
  isRendering = true;
  setTimeout(() => {
    try {
      if (!isHeaderRendered) {
        figlet.text("NT EXHAUST", { font: "ANSI Shadow" }, (err, data) => {
          if (!err) headerBox.setContent(`{center}{bold}{cyan-fg}${data}{/cyan-fg}{/bold}{/center}`);
          isHeaderRendered = true;
        });
      }
      screen.render();
    } catch (error) {
      addLog(`UI render error: ${error.message}`, "error");
    }
    renderQueue.shift();
    isRendering = false;
    if (renderQueue.length > 0) safeRender();
  }, 100);
}

function adjustLayout() {
  const screenHeight = screen.height || 24;
  const screenWidth = screen.width || 80;

  headerBox.height = Math.max(6, Math.floor(screenHeight * 0.15));
  statusBox.top = headerBox.height;
  statusBox.height = Math.max(3, Math.floor(screenHeight * 0.07));

  walletBox.top = headerBox.height + statusBox.height;
  walletBox.width = Math.floor(screenWidth * 0.4);
  walletBox.height = Math.floor(screenHeight * 0.35);

  logBox.top = headerBox.height + statusBox.height;
  logBox.left = Math.floor(screenWidth * 0.41);
  logBox.width = Math.floor(screenWidth * 0.6);
  logBox.height = screenHeight - (headerBox.height + statusBox.height);

  menuBox.top = headerBox.height + statusBox.height + walletBox.height;
  menuBox.width = Math.floor(screenWidth * 0.4);
  menuBox.height = screenHeight - (headerBox.height + statusBox.height + walletBox.height);

  if (menuBox.top != null) {
    dailyActivitySubMenu.top = menuBox.top;
    dailyActivitySubMenu.width = menuBox.width;
    dailyActivitySubMenu.height = menuBox.height;
    dailyActivitySubMenu.left = menuBox.left;
    swapRepetitionsForm.width = Math.floor(screenWidth * 0.3);
    swapRepetitionsForm.height = Math.floor(screenHeight * 0.3);
    iopnSwapAmountConfigForm.width = Math.floor(screenWidth * 0.3);
    iopnSwapAmountConfigForm.height = Math.floor(screenHeight * 0.5);
    opntSwapAmountConfigForm.width = Math.floor(screenWidth * 0.3);
    opntSwapAmountConfigForm.height = Math.floor(screenHeight * 0.5);
    tusdtSwapAmountConfigForm.width = Math.floor(screenWidth * 0.3);
    tusdtSwapAmountConfigForm.height = Math.floor(screenHeight * 0.5);
    tbnbSwapAmountConfigForm.width = Math.floor(screenWidth * 0.3);
    tbnbSwapAmountConfigForm.height = Math.floor(screenHeight * 0.5);
    wopnSwapAmountConfigForm.width = Math.floor(screenWidth * 0.3);
    wopnSwapAmountConfigForm.height = Math.floor(screenHeight * 0.5);
  }

  safeRender();
}

function updateStatus() {
  const isProcessing = activityRunning || isCycleRunning;
  const status = activityRunning
    ? `${loadingSpinner[spinnerIndex]} {yellow-fg}Running{/yellow-fg}`
    : isCycleRunning
      ? `${loadingSpinner[spinnerIndex]} {yellow-fg}Waiting for next cycle{/yellow-fg}`
      : "{green-fg}Idle{/green-fg}";
  const statusText = `Status: ${status} | Active Account: ${getShortAddress(walletInfo.address)} | Total Accounts: ${privateKeys.length} | Swap: ${dailyActivityConfig.swapRepetitions}x | AUTO BOT IOPN TESTNET`;
  try {
    statusBox.setContent(statusText);
  } catch (error) {
    addLog(`Status update error: ${error.message}`, "error");
  }
  if (isProcessing) {
    if (blinkCounter % 1 === 0) {
      statusBox.style.border.fg = borderBlinkColors[borderBlinkIndex];
      borderBlinkIndex = (borderBlinkIndex + 1) % borderBlinkColors.length;
    }
    blinkCounter++;
  } else {
    statusBox.style.border.fg = "cyan";
  }
  spinnerIndex = (spinnerIndex + 1) % loadingSpinner.length;
  safeRender();
}

async function updateWallets(options = { quiet: false }) {
  const { quiet } = options;
  const header = `{bold}{cyan-fg}     Address{/cyan-fg}{/bold}       {bold}{cyan-fg}IOPN{/cyan-fg}{/bold}       {bold}{cyan-fg}OPNT{/cyan-fg}{/bold}       {bold}{cyan-fg}tUSDT{/cyan-fg}{/bold}       {bold}{cyan-fg}tBNB{/cyan-fg}{/bold}       {bold}{cyan-fg}WOPN{/cyan-fg}{/bold}`;
  const separator = "{grey-fg}--------------------------------------------------------------------------------{/grey-fg}";
  try {
    const walletData = await updateWalletData();
    walletBox.setItems([header, separator, ...walletData]);
    walletBox.select(0);
  } catch (error) {
    addLog(`Wallet update error: ${error.message}`, "error");
  }
  if (!quiet) addLog("Wallet data updated.", "info");
  safeRender();
}

function updateLogs() {
  try {
    logBox.setContent(transactionLogs.join("\n") || "{grey-fg}Tidak ada log tersedia.{/grey-fg}");
    logBox.setScrollPerc(100);
  } catch (error) {
    addLog(`Log update error: ${error.message}`, "error");
  }
  safeRender();
}

function updateMenu() {
  try {
    menuBox.setItems(
      isCycleRunning
        ? ["Stop Activity", "Set Manual Config", "Clear Logs", "Refresh", "Exit"]
        : ["Start Auto Daily Activity", "Set Manual Config", "Clear Logs", "Refresh", "Exit"]
    );
  } catch (error) {
    addLog(`Menu update error: ${error.message}`, "error");
  }
  safeRender();
}

const statusInterval = setInterval(updateStatus, 100);

menuBox.on("select", async item => {
  const action = item.getText();
  switch (action) {
    case "Start Auto Daily Activity":
      if (isCycleRunning) {
        addLog("Cycle is still running. Stop the current cycle first.", "error");
      } else {
        await runDailyActivity();
      }
      break;
    case "Stop Activity":
      if (!isCycleRunning) {
        addLog("Tidak ada siklus yang berjalan.", "info");
      } else {
        shouldStop = true;
        if (dailyActivityInterval) {
          clearTimeout(dailyActivityInterval);
          dailyActivityInterval = null;
        }
        addLog("Stopping daily activity... Please wait for ongoing processes to complete.", "info");
        const stopCheckInterval = setInterval(() => {
          if (activeProcesses <= 0) {
            clearInterval(stopCheckInterval);
            activityRunning = false;
            isCycleRunning = false;
            hasLoggedSleepInterrupt = false;
            activeProcesses = 0;
            addLog(`Daily activity stopped successfully.`, "success");
            updateMenu();
            updateStatus();
            safeRender();
          } else {
            addLog(`Waiting for ${activeProcesses} process to complete...`, "info");
          }
        }, 1000);
      }
      break;
    case "Set Manual Config":
      menuBox.hide();
      dailyActivitySubMenu.show();
      setTimeout(() => {
        if (dailyActivitySubMenu.visible) {
          screen.focusPush(dailyActivitySubMenu);
          dailyActivitySubMenu.select(0);
          safeRender();
        }
      }, 100);
      break;
    case "Clear Logs":
      clearTransactionLogs();
      break;
    case "Refresh":
      await updateWallets();
      break;
    case "Exit":
      clearInterval(statusInterval);
      process.exit(0);
  }
  menuBox.focus();
  safeRender();
});

dailyActivitySubMenu.on("select", item => {
  const action = item.getText();
  switch (action) {
    case "Set Swap Config":
      swapRepetitionsForm.show();
      setTimeout(() => {
        if (swapRepetitionsForm.visible) {
          screen.focusPush(swapRepetitionsInput);
          swapRepetitionsInput.setValue(dailyActivityConfig.swapRepetitions.toString());
          safeRender();
        }
      }, 100);
      break;
    case "Set IOPN Swap Amount Config":
      iopnSwapAmountConfigForm.show();
      setTimeout(() => {
        if (iopnSwapAmountConfigForm.visible) {
          screen.focusPush(minIopnSwapAmountInput);
          minIopnSwapAmountInput.setValue(dailyActivityConfig.minIopnSwapAmount.toString());
          maxIopnSwapAmountInput.setValue(dailyActivityConfig.maxIopnSwapAmount.toString());
          safeRender();
        }
      }, 100);
      break;
    case "Set OPNT Swap Amount Config":
      opntSwapAmountConfigForm.show();
      setTimeout(() => {
        if (opntSwapAmountConfigForm.visible) {
          screen.focusPush(minOpntSwapAmountInput);
          minOpntSwapAmountInput.setValue(dailyActivityConfig.minOpntSwapAmount.toString());
          maxOpntSwapAmountInput.setValue(dailyActivityConfig.maxOpntSwapAmount.toString());
          safeRender();
        }
      }, 100);
      break;
    case "Set tUSDT Swap Amount Config":
      tusdtSwapAmountConfigForm.show();
      setTimeout(() => {
        if (tusdtSwapAmountConfigForm.visible) {
          screen.focusPush(minTusdtSwapAmountInput);
          minTusdtSwapAmountInput.setValue(dailyActivityConfig.minTusdtSwapAmount.toString());
          maxTusdtSwapAmountInput.setValue(dailyActivityConfig.maxTusdtSwapAmount.toString());
          safeRender();
        }
      }, 100);
      break;
    case "Set tBNB Swap Amount Config":
      tbnbSwapAmountConfigForm.show();
      setTimeout(() => {
        if (tbnbSwapAmountConfigForm.visible) {
          screen.focusPush(minTbnbSwapAmountInput);
          minTbnbSwapAmountInput.setValue(dailyActivityConfig.minTbnbSwapAmount.toString());
          maxTbnbSwapAmountInput.setValue(dailyActivityConfig.maxTbnbSwapAmount.toString());
          safeRender();
        }
      }, 100);
      break;
    case "Set WOPN Swap Amount Config":
      wopnSwapAmountConfigForm.show();
      setTimeout(() => {
        if (wopnSwapAmountConfigForm.visible) {
          screen.focusPush(minWopnSwapAmountInput);
          minWopnSwapAmountInput.setValue(dailyActivityConfig.minWopnSwapAmount.toString());
          maxWopnSwapAmountInput.setValue(dailyActivityConfig.maxWopnSwapAmount.toString());
          safeRender();
        }
      }, 100);
      break;
    case "Back to Main Menu":
      dailyActivitySubMenu.hide();
      menuBox.show();
      setTimeout(() => {
        if (menuBox.visible) {
          screen.focusPush(menuBox);
          menuBox.select(0);
          safeRender();
        }
      }, 100);
      break;
  }
});

swapRepetitionsInput.key(["enter"], () => {
  swapRepetitionsForm.submit();
});

swapRepetitionsForm.on("submit", () => {
  const repetitionsText = swapRepetitionsInput.getValue().trim();
  let repetitions;
  try {
    repetitions = parseInt(repetitionsText, 10);
    if (isNaN(repetitions) || repetitions < 1 || repetitions > 1000) {
      addLog("Invalid input. Please enter a number between 1 and 1000.", "error");
      swapRepetitionsInput.setValue("");
      screen.focusPush(swapRepetitionsInput);
      safeRender();
      return;
    }
  } catch (error) {
    addLog(`Invalid format: ${error.message}`, "error");
    swapRepetitionsInput.setValue("");
    screen.focusPush(swapRepetitionsInput);
    safeRender();
    return;
  }

  dailyActivityConfig.swapRepetitions = repetitions;
  addLog(`Swap Config set to ${repetitions}`, "success");
  saveConfig();
  updateStatus();

  swapRepetitionsForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

swapRepetitionsSubmitButton.on("press", () => {
  swapRepetitionsForm.submit();
});

swapRepetitionsForm.key(["escape"], () => {
  swapRepetitionsForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

minIopnSwapAmountInput.key(["enter"], () => {
  screen.focusPush(maxIopnSwapAmountInput);
});

maxIopnSwapAmountInput.key(["enter"], () => {
  iopnSwapAmountConfigForm.submit();
});

iopnSwapAmountSubmitButton.on("press", () => {
  iopnSwapAmountConfigForm.submit();
});

iopnSwapAmountConfigForm.on("submit", () => {
  const minText = minIopnSwapAmountInput.getValue().trim();
  const maxText = maxIopnSwapAmountInput.getValue().trim();
  let minAmount, maxAmount;
  try {
    minAmount = parseFloat(minText);
    maxAmount = parseFloat(maxText);
    if (isNaN(minAmount) || isNaN(maxAmount) || minAmount <= 0 || maxAmount <= 0 || minAmount >= maxAmount) {
      addLog("Invalid input. Min and Max must be positive numbers with Min < Max.", "error");
      minIopnSwapAmountInput.setValue("");
      maxIopnSwapAmountInput.setValue("");
      screen.focusPush(minIopnSwapAmountInput);
      safeRender();
      return;
    }
  } catch (error) {
    addLog(`Invalid format: ${error.message}`, "error");
    minIopnSwapAmountInput.setValue("");
    maxIopnSwapAmountInput.setValue("");
    screen.focusPush(minIopnSwapAmountInput);
    safeRender();
    return;
  }

  dailyActivityConfig.minIopnSwapAmount = minAmount;
  dailyActivityConfig.maxIopnSwapAmount = maxAmount;
  addLog(`IOPN Swap Amount Config set to Min: ${minAmount}, Max: ${maxAmount}`, "success");
  saveConfig();
  updateStatus();

  iopnSwapAmountConfigForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

iopnSwapAmountConfigForm.key(["escape"], () => {
  iopnSwapAmountConfigForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

minOpntSwapAmountInput.key(["enter"], () => {
  screen.focusPush(maxOpntSwapAmountInput);
});

maxOpntSwapAmountInput.key(["enter"], () => {
  opntSwapAmountConfigForm.submit();
});

opntSwapAmountSubmitButton.on("press", () => {
  opntSwapAmountConfigForm.submit();
});

opntSwapAmountConfigForm.on("submit", () => {
  const minText = minOpntSwapAmountInput.getValue().trim();
  const maxText = maxOpntSwapAmountInput.getValue().trim();
  let minAmount, maxAmount;
  try {
    minAmount = parseFloat(minText);
    maxAmount = parseFloat(maxText);
    if (isNaN(minAmount) || isNaN(maxAmount) || minAmount <= 0 || maxAmount <= 0 || minAmount >= maxAmount) {
      addLog("Invalid input. Min and Max must be positive numbers with Min < Max.", "error");
      minOpntSwapAmountInput.setValue("");
      maxOpntSwapAmountInput.setValue("");
      screen.focusPush(minOpntSwapAmountInput);
      safeRender();
      return;
    }
  } catch (error) {
    addLog(`Invalid format: ${error.message}`, "error");
    minOpntSwapAmountInput.setValue("");
    maxOpntSwapAmountInput.setValue("");
    screen.focusPush(minOpntSwapAmountInput);
    safeRender();
    return;
  }

  dailyActivityConfig.minOpntSwapAmount = minAmount;
  dailyActivityConfig.maxOpntSwapAmount = maxAmount;
  addLog(`OPNT Swap Amount Config set to Min: ${minAmount}, Max: ${maxAmount}`, "success");
  saveConfig();
  updateStatus();

  opntSwapAmountConfigForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

opntSwapAmountConfigForm.key(["escape"], () => {
  opntSwapAmountConfigForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

minTusdtSwapAmountInput.key(["enter"], () => {
  screen.focusPush(maxTusdtSwapAmountInput);
});

maxTusdtSwapAmountInput.key(["enter"], () => {
  tusdtSwapAmountConfigForm.submit();
});

tusdtSwapAmountSubmitButton.on("press", () => {
  tusdtSwapAmountConfigForm.submit();
});

tusdtSwapAmountConfigForm.on("submit", () => {
  const minText = minTusdtSwapAmountInput.getValue().trim();
  const maxText = maxTusdtSwapAmountInput.getValue().trim();
  let minAmount, maxAmount;
  try {
    minAmount = parseFloat(minText);
    maxAmount = parseFloat(maxText);
    if (isNaN(minAmount) || isNaN(maxAmount) || minAmount <= 0 || maxAmount <= 0 || minAmount >= maxAmount) {
      addLog("Invalid input. Min and Max must be positive numbers with Min < Max.", "error");
      minTusdtSwapAmountInput.setValue("");
      maxTusdtSwapAmountInput.setValue("");
      screen.focusPush(minTusdtSwapAmountInput);
      safeRender();
      return;
    }
  } catch (error) {
    addLog(`Invalid format: ${error.message}`, "error");
    minTusdtSwapAmountInput.setValue("");
    maxTusdtSwapAmountInput.setValue("");
    screen.focusPush(minTusdtSwapAmountInput);
    safeRender();
    return;
  }

  dailyActivityConfig.minTusdtSwapAmount = minAmount;
  dailyActivityConfig.maxTusdtSwapAmount = maxAmount;
  addLog(`tUSDT Swap Amount Config set to Min: ${minAmount}, Max: ${maxAmount}`, "success");
  saveConfig();
  updateStatus();

  tusdtSwapAmountConfigForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

tusdtSwapAmountConfigForm.key(["escape"], () => {
  tusdtSwapAmountConfigForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

minTbnbSwapAmountInput.key(["enter"], () => {
  screen.focusPush(maxTbnbSwapAmountInput);
});

maxTbnbSwapAmountInput.key(["enter"], () => {
  tbnbSwapAmountConfigForm.submit();
});

tbnbSwapAmountSubmitButton.on("press", () => {
  tbnbSwapAmountConfigForm.submit();
});

tbnbSwapAmountConfigForm.on("submit", () => {
  const minText = minTbnbSwapAmountInput.getValue().trim();
  const maxText = maxTbnbSwapAmountInput.getValue().trim();
  let minAmount, maxAmount;
  try {
    minAmount = parseFloat(minText);
    maxAmount = parseFloat(maxText);
    if (isNaN(minAmount) || isNaN(maxAmount) || minAmount <= 0 || maxAmount <= 0 || minAmount >= maxAmount) {
      addLog("Invalid input. Min and Max must be positive numbers with Min < Max.", "error");
      minTbnbSwapAmountInput.setValue("");
      maxTbnbSwapAmountInput.setValue("");
      screen.focusPush(minTbnbSwapAmountInput);
      safeRender();
      return;
    }
  } catch (error) {
    addLog(`Invalid format: ${error.message}`, "error");
    minTbnbSwapAmountInput.setValue("");
    maxTbnbSwapAmountInput.setValue("");
    screen.focusPush(minTbnbSwapAmountInput);
    safeRender();
    return;
  }

  dailyActivityConfig.minTbnbSwapAmount = minAmount;
  dailyActivityConfig.maxTbnbSwapAmount = maxAmount;
  addLog(`tBNB Swap Amount Config set to Min: ${minAmount}, Max: ${maxAmount}`, "success");
  saveConfig();
  updateStatus();

  tbnbSwapAmountConfigForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

tbnbSwapAmountConfigForm.key(["escape"], () => {
  tbnbSwapAmountConfigForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

minWopnSwapAmountInput.key(["enter"], () => {
  screen.focusPush(maxWopnSwapAmountInput);
});

maxWopnSwapAmountInput.key(["enter"], () => {
  wopnSwapAmountConfigForm.submit();
});

wopnSwapAmountSubmitButton.on("press", () => {
  wopnSwapAmountConfigForm.submit();
});

wopnSwapAmountConfigForm.on("submit", () => {
  const minText = minWopnSwapAmountInput.getValue().trim();
  const maxText = maxWopnSwapAmountInput.getValue().trim();
  let minAmount, maxAmount;
  try {
    minAmount = parseFloat(minText);
    maxAmount = parseFloat(maxText);
    if (isNaN(minAmount) || isNaN(maxAmount) || minAmount <= 0 || maxAmount <= 0 || minAmount >= maxAmount) {
      addLog("Invalid input. Min and Max must be positive numbers with Min < Max.", "error");
      minWopnSwapAmountInput.setValue("");
      maxWopnSwapAmountInput.setValue("");
      screen.focusPush(minWopnSwapAmountInput);
      safeRender();
      return;
    }
  } catch (error) {
    addLog(`Invalid format: ${error.message}`, "error");
    minWopnSwapAmountInput.setValue("");
    maxWopnSwapAmountInput.setValue("");
    screen.focusPush(minWopnSwapAmountInput);
    safeRender();
    return;
  }

  dailyActivityConfig.minWopnSwapAmount = minAmount;
  dailyActivityConfig.maxWopnSwapAmount = maxAmount;
  addLog(`WOPN Swap Amount Config set to Min: ${minAmount}, Max: ${maxAmount}`, "success");
  saveConfig();
  updateStatus();

  wopnSwapAmountConfigForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

wopnSwapAmountConfigForm.key(["escape"], () => {
  wopnSwapAmountConfigForm.hide();
  dailyActivitySubMenu.show();
  setTimeout(() => {
    if (dailyActivitySubMenu.visible) {
      screen.focusPush(dailyActivitySubMenu);
      dailyActivitySubMenu.select(0);
      safeRender();
    }
  }, 100);
});

dailyActivitySubMenu.key(["escape"], () => {
  dailyActivitySubMenu.hide();
  menuBox.show();
  setTimeout(() => {
    if (menuBox.visible) {
      screen.focusPush(menuBox);
      menuBox.select(0);
      safeRender();
    }
  }, 100);
});

screen.key(["escape", "q", "C-c"], () => {
  addLog("Exiting application", "info");
  clearInterval(statusInterval);
  process.exit(0);
});

async function initialize() {
  loadConfig();
  loadPrivateKeys();
  loadProxies();
  updateStatus();
  updateWallets();
  updateLogs();
  safeRender();
  menuBox.focus();
}

setTimeout(() => {
  adjustLayout();
  screen.on("resize", adjustLayout);
}, 100);

initialize();