// ==========================================
// Projekt: Shugo-Eventplaner (Version 8.0)
// Beschreibung: PostgreSQL-Persistenz (Railway), Auswahl Gruppe (max. 5) vs. Raid (max. 10),
// getrennte Dropdowns, Reserve-System, DM-Wizard, Live-Dashboard & Auto-Delete (Europe/Berlin).
// Code by Cyrill
// ==========================================

const { Pool } = require('pg');
const {
    Client,
    GatewayIntentBits,
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    ButtonBuilder,
    ButtonStyle
} = require('discord.js');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.MessageContent
    ]
});

// ==========================================
// PostgreSQL Datenbank-Pool (Railway)
// ==========================================
if (!process.env.DATABASE_URL) {
    console.warn('[PostgreSQL] WARNUNG: DATABASE_URL ist nicht gesetzt!');
}

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false }
});

pool.on('error', (err) => {
    console.error('[PostgreSQL] Unerwarteter Pool-Fehler:', err);
});

// ==========================================
// Globale Konfiguration für das Auto-Delete
// Löschzeit in Minuten nach dem Event-Start
// ==========================================
const AUTO_DELETE_DELAY_MINUTES = 30;

const activeEvents = new Map();     // messageId -> EventData
const activeDashboards = new Map(); // channelId -> { messageId, guildId }
const wizardSessions = new Map();   // userId -> Wizard State

// ==========================================
// Vordefinierte Auswahl für GRUPPE (max. 5 Member)
// ==========================================
const PREDEFINED_GROUP_TITLES = [
    { label: 'Kraohöhle (Erkundung)', value: 'Kraohöhle Erkundung', description: 'Dungeon Erkundung', emoji: '🗺️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Kraohoehle.jpg' },
    { label: 'Kraohöhle (Eroberung)', value: 'Kraohöhle Eroberung', description: 'Dungeon Eroberung', emoji: '⚔️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Kraohoehle.jpg' },
    { label: 'Draupnir (Erkundung)', value: 'Draupnir Erkundung', description: 'Dungeon Erkundung', emoji: '🗺️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Draupnir.jpg' },
    { label: 'Draupnir (Eroberung)', value: 'Draupnir Eroberung', description: 'Dungeon Eroberung', emoji: '⚔️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Draupnir.jpg' },
    { label: 'Uruguguschlucht (Erkundung)', value: 'Uruguguschlucht Erkundung', description: 'Dungeon Erkundung', emoji: '🗺️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Uruguguschlucht.jpg' },
    { label: 'Uruguguschlucht (Eroberung)', value: 'Uruguguschlucht Eroberung', description: 'Dungeon Eroberung', emoji: '⚔️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Uruguguschlucht.jpg' },
    { label: 'Vakrons Luftinsel (Erkundung)', value: 'Vakrons Luftinsel Erkundung', description: 'Dungeon Erkundung', emoji: '🗺️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Vakrons_Luftinsel.jpg' },
    { label: 'Vakrons Luftinsel (Eroberung)', value: 'Vakrons Luftinsel Eroberung', description: 'Dungeon Eroberung', emoji: '⚔️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Vakrons_Luftinsel.jpg' },
    { label: 'Feuertempel (Erkundung)', value: 'Feuertempel Erkundung', description: 'Dungeon Erkundung', emoji: '🗺️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Feuertempel.jpg' },
    { label: 'Feuertempel (Eroberung)', value: 'Feuertempel Eroberung', description: 'Dungeon Eroberung', emoji: '⚔️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Feuertempel.jpg' },
    { label: 'Grimmhornhöhle (Erkundung)', value: 'Grimmhornhöhle Erkundung', description: 'Dungeon Erkundung', emoji: '🗺️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Grimmhornhoehle.jpg' },
    { label: 'Grimmhornhöhle (Eroberung)', value: 'Grimmhornhöhle Eroberung', description: 'Dungeon Eroberung', emoji: '⚔️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Grimmhornhoehle.jpg' },
    { label: 'Abyss Raid', value: 'Abyss Raid', description: 'Abyss (Gruppe)', emoji: '🔥', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Abys.jpg' },
    { label: 'Transzendenz', value: 'Transzendenz', description: 'Transzendenz', emoji: '✨', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Transzendenz.jpg' },
    { label: 'Arena', value: 'Arena', description: 'Arena', emoji: '🛡️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/Arena.jpg' },
    { label: 'Farming', value: 'Farming', description: 'Farming', emoji: '🌾', bgImage: null },
    { label: 'Eigener Titel', value: 'CUSTOM_TITLE', description: 'Gib einen eigenen Gruppen-Namen ein', emoji: '✏️', bgImage: null }
];

// ==========================================
// Vordefinierte Auswahl für RAID (max. 10 Member)
// ==========================================
const PREDEFINED_RAID_TITLES = [
    { label: 'Ludra', value: 'Ludra', description: '10 Spieler Raid', emoji: '🐉', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/ludra.jpg' },
    { label: 'Läuterungsstätte der Korrosion', value: 'Läuterungsstätte der Korrosion', description: '10 Spieler Raid', emoji: '🔥', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/ldk.jpg' },
    { label: 'Sonstiger 10 Spieler Raid', value: 'Sonstiger 10 Spieler Raid', description: 'Allgemeiner 10 Spieler Raid', emoji: '⚔️', bgImage: 'https://raw.githubusercontent.com/TimoEwert/Discord-Shugo-Eventplaner/main/images/raid.jpg' },
    { label: 'Eigener Raid-Titel', value: 'CUSTOM_TITLE', description: 'Gib einen eigenen Raid-Namen ein', emoji: '✏️', bgImage: null }
];

// ==========================================
// PostgreSQL Hilfsfunktionen (Schema, Laden, Speichern, Löschen)
// ==========================================
async function ensureDatabaseSchema() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS events (
            message_id TEXT PRIMARY KEY,
            guild_id TEXT NOT NULL,
            channel_id TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            event_time TEXT NOT NULL,
            event_type TEXT NOT NULL CHECK (event_type IN ('group', 'raid')),
            max_members INTEGER NOT NULL CHECK (max_members IN (5, 10)),
            bg_image TEXT,
            creator TEXT NOT NULL,
            creator_id TEXT NOT NULL,
            expire_timestamp BIGINT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS event_signups (
            event_id TEXT NOT NULL REFERENCES events(message_id) ON DELETE CASCADE,
            user_id TEXT NOT NULL,
            tag TEXT NOT NULL,
            class_name TEXT NOT NULL,
            emoji TEXT NOT NULL,
            joined_at BIGINT NOT NULL,
            PRIMARY KEY (event_id, user_id)
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS dashboards (
            channel_id TEXT PRIMARY KEY,
            guild_id TEXT NOT NULL,
            message_id TEXT NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    `);

    await pool.query(`CREATE INDEX IF NOT EXISTS idx_events_expire ON events(expire_timestamp);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_signups_event_joined ON event_signups(event_id, joined_at);`);
}

async function loadFromDatabase() {
    activeEvents.clear();
    activeDashboards.clear();

    const eventsRes = await pool.query(`SELECT * FROM events ORDER BY created_at ASC`);
    for (const row of eventsRes.rows) {
        activeEvents.set(row.message_id, {
            title: row.title,
            description: row.description,
            time: row.event_time,
            eventType: row.event_type || 'group',
            maxMembers: Number(row.max_members) || 5,
            bgImage: row.bg_image || null,
            creator: row.creator,
            creatorId: row.creator_id,
            channelId: row.channel_id,
            guildId: row.guild_id,
            expireTimestamp: row.expire_timestamp ? Number(row.expire_timestamp) : null,
            signups: new Map()
        });
    }

    const signupsRes = await pool.query(`SELECT * FROM event_signups ORDER BY joined_at ASC`);
    for (const row of signupsRes.rows) {
        const ev = activeEvents.get(row.event_id);
        if (ev) {
            ev.signups.set(row.user_id, {
                tag: row.tag,
                className: row.class_name,
                emoji: row.emoji,
                joinedAt: Number(row.joined_at)
            });
        }
    }

    const dashboardsRes = await pool.query(`SELECT * FROM dashboards`);
    for (const row of dashboardsRes.rows) {
        activeDashboards.set(row.channel_id, {
            messageId: row.message_id,
            guildId: row.guild_id
        });
    }

    console.log(`[PostgreSQL] ${activeEvents.size} Events und ${activeDashboards.size} Dashboards geladen.`);
}

async function saveNewEventToDb(messageId, eventData) {
    await pool.query(
        `INSERT INTO events (
            message_id, guild_id, channel_id, title, description, event_time,
            event_type, max_members, bg_image, creator, creator_id, expire_timestamp
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
            messageId,
            eventData.guildId,
            eventData.channelId,
            eventData.title,
            eventData.description,
            eventData.time,
            eventData.eventType,
            eventData.maxMembers,
            eventData.bgImage,
            eventData.creator,
            eventData.creatorId,
            eventData.expireTimestamp
        ]
    );
}

async function upsertSignupInDb(eventId, userId, signupData) {
    await pool.query(
        `INSERT INTO event_signups (event_id, user_id, tag, class_name, emoji, joined_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (event_id, user_id)
         DO UPDATE SET
            tag = EXCLUDED.tag,
            class_name = EXCLUDED.class_name,
            emoji = EXCLUDED.emoji`,
        [eventId, userId, signupData.tag, signupData.className, signupData.emoji, signupData.joinedAt]
    );
}

async function deleteSignupFromDb(eventId, userId) {
    await pool.query(
        `DELETE FROM event_signups WHERE event_id = $1 AND user_id = $2`,
        [eventId, userId]
    );
}

async function deleteEventFromDb(messageId) {
    await pool.query(`DELETE FROM events WHERE message_id = $1`, [messageId]);
}

async function upsertDashboardInDb(channelId, guildId, messageId) {
    await pool.query(
        `INSERT INTO dashboards (channel_id, guild_id, message_id, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (channel_id)
         DO UPDATE SET
            guild_id = EXCLUDED.guild_id,
            message_id = EXCLUDED.message_id,
            updated_at = NOW()`,
        [channelId, guildId, messageId]
    );
}

async function deleteDashboardFromDb(channelId) {
    await pool.query(`DELETE FROM dashboards WHERE channel_id = $1`, [channelId]);
}

// ==========================================
// Hilfsfunktionen für Embeds (Hauptkader + Reserve)
// ==========================================
function getSortedSignups(eventData) {
    return Array.from(eventData.signups.entries())
        .sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
}

function buildEventEmbed(eventData) {
    const maxMembers = eventData.maxMembers || 5;
    const typeLabel = eventData.eventType === 'raid' ? '⚔️ Raid (max. 10)' : '👥 Gruppe (max. 5)';
    const sortedSignups = getSortedSignups(eventData);

    const mainRoster = sortedSignups.slice(0, maxMembers);
    const reserveRoster = sortedSignups.slice(maxMembers);

    let mainText = '';
    for (const [, data] of mainRoster) {
        mainText += `${data.emoji} **${data.className}**: ${data.tag}\n`;
    }
    if (mainText === '') mainText = '*Noch keine Anmeldungen*';

    const embed = new EmbedBuilder()
        .setTitle(`📅 ${eventData.eventType === 'raid' ? 'Raid' : 'Gruppe'}: ${eventData.title}`)
        .setDescription(eventData.description)
        .setColor(eventData.eventType === 'raid' ? 0xE74C3C : 0x0099FF);

    if (eventData.bgImage) {
        embed.setImage(eventData.bgImage);
    }

    embed.addFields(
        { name: '🕒 Datum / Uhrzeit', value: eventData.time, inline: true },
        { name: '🎯 Modus', value: typeLabel, inline: true },
        { name: '👑 Erstellt von', value: eventData.creator, inline: true },
        { name: `👥 Aufstellung (${mainRoster.length}/${maxMembers})`, value: mainText, inline: false }
    );

    if (reserveRoster.length > 0) {
        let reserveText = '';
        reserveRoster.forEach(([, data], index) => {
            reserveText += `${index + 1}. ${data.emoji} **${data.className}**: ${data.tag} *(Reserve)*\n`;
        });
        embed.addFields({
            name: `⏳ Reserve (${reserveRoster.length})`,
            value: reserveText,
            inline: false
        });
    }

    embed
        .setFooter({ text: 'Shugo-Eventplaner v8.0 - Wähle deine Klasse unten aus.' })
        .setTimestamp();

    return embed;
}

function buildDashboardEmbed() {
    const dashboardEmbed = new EmbedBuilder()
        .setTitle('📋 Shugo-Eventplaner Dashboard (Live)')
        .setDescription('Übersicht aller aktuell aktiven Gruppen und Raids auf dem Server.')
        .setColor(0xFFD700)
        .setTimestamp();

    if (activeEvents.size === 0) {
        dashboardEmbed.addFields({ name: 'Aktive Events', value: '*Derzeit sind keine Events geplant.*' });
    } else {
        let eventListText = '';
        for (const [msgId, ev] of activeEvents.entries()) {
            const maxMembers = ev.maxMembers || 5;
            const totalSignups = ev.signups.size;
            const mainCount = Math.min(totalSignups, maxMembers);
            const reserveCount = Math.max(0, totalSignups - maxMembers);
            const modeTag = ev.eventType === 'raid' ? '[Raid]' : '[Gruppe]';

            const classCounts = {};
            for (const data of ev.signups.values()) {
                classCounts[data.emoji] = (classCounts[data.emoji] || 0) + 1;
            }

            const emojiList = Object.entries(classCounts)
                .map(([emoji, count]) => `${emoji} ${count}x`)
                .join(' ');

            const countText = reserveCount > 0
                ? `(${mainCount}/${maxMembers} + ${reserveCount} Reserve)`
                : `(${mainCount}/${maxMembers})`;

            const signupStatus = emojiList.length > 0
                ? `${emojiList} ${countText}`
                : countText;

            eventListText += `• ${modeTag} **${ev.title}** ${signupStatus} um *${ev.time}* (Erstellt von ${ev.creator}) - [Zum Event](https://discord.com/channels/${ev.guildId}/${ev.channelId}/${msgId})\n`;
        }
        dashboardEmbed.addFields({ name: 'Geplante Events', value: eventListText });
    }

    return dashboardEmbed;
}

// ==========================================
// Slash Commands
// ==========================================
const commands = [
    new SlashCommandBuilder()
        .setName('event-create')
        .setDescription('Startet die schrittweise Event-Erstellung (Gruppe oder Raid) per Direktnachricht.'),
    new SlashCommandBuilder()
        .setName('dashboard')
        .setDescription('Postet oder aktualisiert das Live-Event-Dashboard in diesem Kanal.')
];

// Live-Dashboard Aktualisierungsfunktion
async function updateAllDashboards() {
    const dashboardEmbed = buildDashboardEmbed();

    const refreshBtn = new ButtonBuilder()
        .setCustomId('dashboard_refresh_btn')
        .setLabel('🔄 Dashboard aktualisieren')
        .setStyle(ButtonStyle.Secondary);

    const row = new ActionRowBuilder().addComponents(refreshBtn);

    for (const [channelId, dashInfo] of activeDashboards.entries()) {
        try {
            const channel = await client.channels.fetch(channelId).catch(() => null);
            if (!channel) continue;
            const dashMsg = await channel.messages.fetch(dashInfo.messageId).catch(() => null);
            if (!dashMsg) {
                activeDashboards.delete(channelId);
                await deleteDashboardFromDb(channelId).catch(() => {});
                continue;
            }

            await dashMsg.edit({ embeds: [dashboardEmbed], components: [row] });
        } catch (err) {
            console.error('Fehler beim Aktualisieren des Dashboards:', err);
        }
    }
}

// Hintergrund-Check für Auto-Delete (30 Minuten nach Event-Start)
setInterval(async () => {
    const now = Date.now();
    let changed = false;

    for (const [messageId, eventData] of activeEvents.entries()) {
        if (eventData.expireTimestamp) {
            console.log(`[Auto-Check] Event "${eventData.title}": Jetzt=${now} | Ziel=${eventData.expireTimestamp} | Differenz=${Math.round((eventData.expireTimestamp - now) / 1000)}s`);

            if (now >= eventData.expireTimestamp) {
                console.log(`[Auto-Delete] Zeit erreicht! Lösche Event "${eventData.title}"...`);
                try {
                    const channel = await client.channels.fetch(eventData.channelId).catch(() => null);
                    if (channel) {
                        const msg = await channel.messages.fetch(messageId).catch(() => null);
                        if (msg) await msg.delete().catch(() => null);
                    }
                } catch (err) {
                    console.error('Fehler beim Löschen der Event-Nachricht:', err);
                }

                try {
                    await deleteEventFromDb(messageId);
                } catch (dbErr) {
                    console.error('Fehler beim Löschen des Events aus PostgreSQL:', dbErr);
                }

                activeEvents.delete(messageId);
                changed = true;
            }
        }
    }

    if (changed) {
        await updateAllDashboards();
    }
}, 10000);

client.once('ready', async () => {
    try {
        await ensureDatabaseSchema();
        await loadFromDatabase();
    } catch (dbErr) {
        console.error('[PostgreSQL] Fehler bei Initialisierung/Laden:', dbErr);
    }

    console.log('[Shugo-Eventplaner v8.0] Bot ist eingeloggt!');
    try {
        await client.application.commands.set(commands);
        console.log('Slash Commands erfolgreich registriert.');
    } catch (error) {
        console.error('Fehler beim Registrieren der Slash Commands:', error);
    }
});

client.on('interactionCreate', async (interaction) => {
    if (interaction.isChatInputCommand()) {
        if (interaction.commandName === 'event-create') {
            const targetChannel = interaction.channel;

            try {
                const dmChannel = await interaction.user.createDM();

                await interaction.reply({
                    content: 'Ich habe dir eine Direktnachricht geschickt, um das Event zu starten!',
                    ephemeral: true
                });

                wizardSessions.set(interaction.user.id, {
                    step: 'SELECT_TYPE',
                    channelId: targetChannel.id,
                    guildId: targetChannel.guildId
                });

                const groupBtn = new ButtonBuilder()
                    .setCustomId('wizard_type_group')
                    .setLabel('👥 Gruppe (max. 5 Member)')
                    .setStyle(ButtonStyle.Primary);

                const raidBtn = new ButtonBuilder()
                    .setCustomId('wizard_type_raid')
                    .setLabel('⚔️ Raid (max. 10 Member)')
                    .setStyle(ButtonStyle.Danger);

                const typeRow = new ActionRowBuilder().addComponents(groupBtn, raidBtn);

                await dmChannel.send({
                    content: '🎯 **Schritt 1/4:** Möchtest du eine **Gruppe (max. 5 Member)** oder einen **Raid (max. 10 Member)** planen?',
                    components: [typeRow]
                });
            } catch (error) {
                console.error('Fehler beim Starten des Wizards:', error);
                if (!interaction.replied) {
                    await interaction.reply({ content: '❌ Konnte keine Direktnachricht senden.', ephemeral: true });
                }
            }
        }

        else if (interaction.commandName === 'dashboard') {
            await interaction.deferReply({ ephemeral: true });

            const dashboardEmbed = buildDashboardEmbed();

            const refreshBtn = new ButtonBuilder()
                .setCustomId('dashboard_refresh_btn')
                .setLabel('🔄 Dashboard aktualisieren')
                .setStyle(ButtonStyle.Secondary);

            const row = new ActionRowBuilder().addComponents(refreshBtn);

            const dashMessage = await interaction.channel.send({ embeds: [dashboardEmbed], components: [row] });
            await dashMessage.pin().catch(() => {});

            activeDashboards.set(interaction.channelId, {
                messageId: dashMessage.id,
                guildId: interaction.guildId
            });

            try {
                await upsertDashboardInDb(interaction.channelId, interaction.guildId, dashMessage.id);
            } catch (dbErr) {
                console.error('Fehler beim Speichern des Dashboards in PostgreSQL:', dbErr);
            }

            await interaction.editReply({ content: '✅ Live-Dashboard erfolgreich erstellt und in PostgreSQL gespeichert!' });
        }
    }

    if (interaction.isStringSelectMenu()) {
        const userId = interaction.user.id;
        const session = wizardSessions.get(userId);

        if (interaction.customId === 'wizard_title_select' && session) {
            const selectedVal = interaction.values[0];
            const sourceList = session.eventType === 'raid' ? PREDEFINED_RAID_TITLES : PREDEFINED_GROUP_TITLES;

            if (selectedVal === 'CUSTOM_TITLE') {
                session.step = 'INPUT_CUSTOM_TITLE';
                session.bgImage = null;
                await interaction.update({ content: '✏️ Du hast **Eigener Titel** gewählt.', components: [] });
                await interaction.user.send({ content: 'Bitte schreibe jetzt deinen **gewünschten Event-Namen** in den Chat:' });
            } else {
                const selectedItem = sourceList.find(item => item.value === selectedVal);
                session.title = selectedItem ? selectedItem.value : selectedVal;
                session.bgImage = selectedItem ? (selectedItem.bgImage || null) : null;
                session.step = 'INPUT_TIME';

                await interaction.update({ content: `✅ Titel gewählt: **${session.title}**`, components: [] });
                await interaction.user.send({
                    content: '🕒 **Schritt 3/4:** Wann findet das Event statt?\n*(Bitte im Chat schreiben, z.B. 25.10.2026 20:00)*'
                });
            }
        }

        // Klassenauswahl im Event-Kanal (Anmeldung)
        else if (interaction.customId === 'select_class') {
            const messageId = interaction.message.id;
            const eventData = activeEvents.get(messageId);

            if (!eventData) {
                return interaction.reply({ content: '❌ Event nicht gefunden.', ephemeral: true });
            }

            const selectedClass = interaction.values[0];
            const emojis = {
                'Magier': '🔥', 'Templer': '🛡️', 'Gladiator': '⚔️', 'Assasine': '🗡️',
                'Waldläufer': '🏹', 'Beschwörer': '👻', 'Kleriker': '❤️', 'Kantor': '⚜️'
            };
            const emoji = emojis[selectedClass] || '📌';

            const existingSignup = eventData.signups.get(interaction.user.id);
            const signupEntry = {
                tag: `<@${interaction.user.id}>`,
                className: selectedClass,
                emoji: emoji,
                joinedAt: existingSignup ? existingSignup.joinedAt : Date.now()
            };

            eventData.signups.set(interaction.user.id, signupEntry);

            try {
                await upsertSignupInDb(messageId, interaction.user.id, signupEntry);
            } catch (dbErr) {
                console.error('Fehler beim Speichern der Anmeldung in PostgreSQL:', dbErr);
            }

            const updatedEmbed = buildEventEmbed(eventData);
            await interaction.update({ embeds: [updatedEmbed] });
            await updateAllDashboards();
        }
    }

    if (interaction.isButton()) {
        const userId = interaction.user.id;
        const session = wizardSessions.get(userId);

        // Wizard Schritt 1/4: Auswahl Gruppe (max. 5) oder Raid (max. 10)
        if ((interaction.customId === 'wizard_type_group' || interaction.customId === 'wizard_type_raid') && session) {
            const isRaid = interaction.customId === 'wizard_type_raid';
            session.eventType = isRaid ? 'raid' : 'group';
            session.maxMembers = isRaid ? 10 : 5;
            session.step = 'SELECT_TITLE';

            const optionsList = isRaid ? PREDEFINED_RAID_TITLES : PREDEFINED_GROUP_TITLES;
            const placeholderText = isRaid
                ? 'Wähle einen Raid aus (max. 10 Member)...'
                : 'Wähle ein Gruppen-Event aus (max. 5 Member)...';

            const titleSelect = new StringSelectMenuBuilder()
                .setCustomId('wizard_title_select')
                .setPlaceholder(placeholderText)
                .addOptions(
                    optionsList.map(item =>
                        new StringSelectMenuOptionBuilder()
                            .setLabel(item.label)
                            .setValue(item.value)
                            .setDescription(item.description)
                            .setEmoji(item.emoji)
                    )
                );

            const row = new ActionRowBuilder().addComponents(titleSelect);

            await interaction.update({
                content: isRaid
                    ? '✅ Modus gewählt: **⚔️ Raid (max. 10 Member)**\n\n📌 **Schritt 2/4:** Welchen Raid möchtest du planen?'
                    : '✅ Modus gewählt: **👥 Gruppe (max. 5 Member)**\n\n📌 **Schritt 2/4:** Welches Gruppen-Event möchtest du planen?',
                components: [row]
            });
        }

        else if (interaction.customId === 'event_decline') {
            const messageId = interaction.message.id;
            const eventData = activeEvents.get(messageId);

            if (!eventData) return interaction.reply({ content: '❌ Event nicht gefunden.', ephemeral: true });

            if (eventData.signups.has(interaction.user.id)) {
                eventData.signups.delete(interaction.user.id);

                try {
                    await deleteSignupFromDb(messageId, interaction.user.id);
                } catch (dbErr) {
                    console.error('Fehler beim Löschen der Anmeldung in PostgreSQL:', dbErr);
                }

                const updatedEmbed = buildEventEmbed(eventData);
                await interaction.update({ embeds: [updatedEmbed] });
                await updateAllDashboards();
            } else {
                await interaction.reply({ content: 'Du stehst auf keiner Anmeldeliste.', ephemeral: true });
            }
        }

        else if (interaction.customId.startsWith('creator_delete_')) {
            const targetMsgId = interaction.customId.replace('creator_delete_', '');
            const eventData = activeEvents.get(targetMsgId);

            if (!eventData) return interaction.reply({ content: '❌ Event existiert nicht mehr.', ephemeral: true });

            try {
                const channel = await client.channels.fetch(eventData.channelId).catch(() => null);
                if (channel) {
                    const msg = await channel.messages.fetch(targetMsgId).catch(() => null);
                    if (msg) await msg.delete().catch(() => null);
                }
            } catch (err) {}

            try {
                await deleteEventFromDb(targetMsgId);
            } catch (dbErr) {
                console.error('Fehler beim Löschen des Events in PostgreSQL:', dbErr);
            }

            activeEvents.delete(targetMsgId);
            await updateAllDashboards();
            await interaction.update({ content: '🗑️ Event wurde erfolgreich gelöscht.', components: [] });
        }

        else if (interaction.customId === 'dashboard_refresh_btn' || interaction.customId === 'dm_refresh_dashboard') {
            await updateAllDashboards();
            await interaction.reply({ content: '🔄 Dashboard wurde aktualisiert!', ephemeral: true });
        }
    }
});

client.on('messageCreate', async (message) => {
    if (message.author.bot) return;
    if (message.guild) return;

    const userId = message.author.id;
    const session = wizardSessions.get(userId);
    if (!session) return;

    if (session.step === 'INPUT_CUSTOM_TITLE') {
        session.title = message.content.trim();
        session.step = 'INPUT_TIME';

        await message.reply('✅ Eigener Titel gespeichert!\n\n🕒 **Schritt 3/4:** Wann findet das Event statt?\n*(Bitte im Chat schreiben, z.B. 25.10.2026 20:00)*');
    }

    else if (session.step === 'INPUT_TIME') {
        session.timeStr = message.content.trim();
        session.step = 'INPUT_DESC';

        await message.reply('📝 **Schritt 4/4:** Bitte schreibe nun noch eine kurze Beschreibung oder Taktik in den Chat:');
    }

    else if (session.step === 'INPUT_DESC') {
        const eventDesc = message.content.trim();

        let expireTimestamp = null;
        try {
            const parts = session.timeStr.trim().split(/\s+/);
            const datePart = parts[0];
            const timePart = parts[1];

            const [day, month, year] = datePart.split('.');
            const [hour, minute] = timePart.split(':');

            // Erstelle ein ISO-String-Format ohne Offset (lokale Zeit als Basis)
            const localIsoString = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour.padStart(2, '0')}:${minute.padStart(2, '0')}:00`;

            // Ziel-Datumsobjekt und Offset-Berechnung für Europe/Berlin
            const targetDateObj = new Date(localIsoString);

            const utcDate = new Date(targetDateObj.toLocaleString('en-US', { timeZone: 'UTC' }));
            const tzDate = new Date(targetDateObj.toLocaleString('en-US', { timeZone: 'Europe/Berlin' }));
            const offsetMs = tzDate.getTime() - utcDate.getTime();

            // Event-Startzeit in Millisekunden UTC berechnen
            const eventStartTimeUtc = targetDateObj.getTime() - offsetMs;

            // Löschzeit = Event-Start + 30 Minuten
            expireTimestamp = eventStartTimeUtc + (AUTO_DELETE_DELAY_MINUTES * 60 * 1000);

            console.log(`[Auto-Delete Parser v8.0] Event "${session.title}" geparst. Lösch-Timestamp (Epoch, nach ${AUTO_DELETE_DELAY_MINUTES} Min.): ${expireTimestamp}`);
        } catch (e) {
            console.error('Fehler beim Parsen des Auto-Delete Timestamps:', e);
        }

        try {
            const targetChannel = await client.channels.fetch(session.channelId);

            const newEventData = {
                title: session.title,
                description: eventDesc,
                time: session.timeStr,
                eventType: session.eventType || 'group',
                maxMembers: session.maxMembers || 5,
                bgImage: session.bgImage || null,
                creator: `<@${userId}>`,
                creatorId: userId,
                channelId: session.channelId,
                guildId: session.guildId,
                expireTimestamp: expireTimestamp,
                signups: new Map()
            };

            const eventEmbed = buildEventEmbed(newEventData);

            const classSelectMenu = new StringSelectMenuBuilder()
                .setCustomId('select_class')
                .setPlaceholder('Melde dich mit deiner Klasse an...')
                .addOptions(
                    new StringSelectMenuOptionBuilder().setLabel('Magier').setValue('Magier').setEmoji('🔥'),
                    new StringSelectMenuOptionBuilder().setLabel('Templer').setValue('Templer').setEmoji('🛡️'),
                    new StringSelectMenuOptionBuilder().setLabel('Gladiator').setValue('Gladiator').setEmoji('⚔️'),
                    new StringSelectMenuOptionBuilder().setLabel('Assasine').setValue('Assasine').setEmoji('🗡️'),
                    new StringSelectMenuOptionBuilder().setLabel('Waldläufer').setValue('Waldläufer').setEmoji('🏹'),
                    new StringSelectMenuOptionBuilder().setLabel('Beschwörer').setValue('Beschwörer').setEmoji('👻'),
                    new StringSelectMenuOptionBuilder().setLabel('Kleriker').setValue('Kleriker').setEmoji('❤️'),
                    new StringSelectMenuOptionBuilder().setLabel('Kantor').setValue('Kantor').setEmoji('⚜️')
                );

            const declineButton = new ButtonBuilder()
                .setCustomId('event_decline')
                .setLabel('Austragen / Absagen')
                .setStyle(ButtonStyle.Danger);

            const rowMenu = new ActionRowBuilder().addComponents(classSelectMenu);
            const rowButton = new ActionRowBuilder().addComponents(declineButton);

            const sentMessage = await targetChannel.send({
                embeds: [eventEmbed],
                components: [rowMenu, rowButton]
            });

            activeEvents.set(sentMessage.id, newEventData);
            await saveNewEventToDb(sentMessage.id, newEventData);
            await updateAllDashboards();

            const deleteBtn = new ButtonBuilder()
                .setCustomId(`creator_delete_${sentMessage.id}`)
                .setLabel('🗑️ Event löschen')
                .setStyle(ButtonStyle.Danger);

            const refreshBtn = new ButtonBuilder()
                .setCustomId('dm_refresh_dashboard')
                .setLabel('🔄 Dashboard aktualisieren')
                .setStyle(ButtonStyle.Secondary);

            const adminRow = new ActionRowBuilder().addComponents(deleteBtn, refreshBtn);

            await message.reply({
                content: `✅ Dein ${newEventData.eventType === 'raid' ? 'Raid' : 'Gruppen-Event'} **"${session.title}"** (max. ${newEventData.maxMembers} Member) wurde erfolgreich im Kanal veröffentlicht!\nDu kannst es hier verwalten:`,
                components: [adminRow]
            });
        } catch (err) {
            console.error('Fehler bei der Event-Finalisierung:', err);
            await message.reply('❌ Ein Fehler ist aufgetreten. Konnte das Event nicht im Kanal posten oder in PostgreSQL speichern.');
        }

        wizardSessions.delete(userId);
    }
});

client.login(process.env.DISCORD_TOKEN);
