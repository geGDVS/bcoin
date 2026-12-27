// ==================== 定点高精度货币工具（与后端 10^8 最小单位保持一致） ====================
const BB_SCALE = 100000000n;
const MAX_BB_UNITS = BigInt(Number.MAX_SAFE_INTEGER) * BB_SCALE + BB_SCALE - 1n;

function decimalToRational(value) {
    if ((typeof value !== 'number' && typeof value !== 'string') ||
        (typeof value === 'number' && !Number.isFinite(value))) return null;
    const text = String(value).trim();
    if (!text || text.length > 64) return null;
    const match = /^([+-]?)(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text);
    if (!match) return null;
    const exponent = Number(match[4] || 0);
    if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 64) return null;
    const fraction = match[3] || '';
    const scale = fraction.length - exponent;
    if (Math.abs(scale) > 128) return null;
    let numerator = BigInt(`${match[2]}${fraction}`);
    let denominator = 1n;
    if (scale > 0) denominator = 10n ** BigInt(scale);
    else if (scale < 0) numerator *= 10n ** BigInt(-scale);
    if (match[1] === '-') numerator = -numerator;
    return { numerator, denominator };
}

function parseBBUnits(value) {
    const rational = decimalToRational(value);
    if (!rational) return null;
    const scaledNumerator = rational.numerator * BB_SCALE;
    if (scaledNumerator % rational.denominator !== 0n) return null;
    const units = scaledNumerator / rational.denominator;
    return units >= -MAX_BB_UNITS && units <= MAX_BB_UNITS ? units : null;
}

function formatBBUnits(units) {
    const sign = units < 0n ? '-' : '';
    const absolute = units < 0n ? -units : units;
    return `${sign}${absolute / BB_SCALE}.${(absolute % BB_SCALE).toString().padStart(8, '0')}`;
}

function formatBB(value) {
    const units = parseBBUnits(value);
    if (units === null) throw new TypeError('BB金额无效或超过8位小数');
    return formatBBUnits(units);
}

function calculateBBInterest(amount, rate, days) {
    const amountUnits = parseBBUnits(amount);
    const rateRational = decimalToRational(rate);
    if (amountUnits === null || amountUnits < 0n || !rateRational ||
        rateRational.numerator < 0n || rateRational.numerator > rateRational.denominator ||
        !Number.isSafeInteger(days) || days < 0) throw new TypeError('BB计息参数无效');
    return formatBBUnits(amountUnits * rateRational.numerator * BigInt(days) / rateRational.denominator);
}
