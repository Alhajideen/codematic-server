'use strict'

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('user_events', {
      id: {
        type: Sequelize.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      tenant_id: {
        type: Sequelize.STRING(128),
        allowNull: false
      },
      user_id: {
        type: Sequelize.STRING(128),
        allowNull: false
      },
      event_id: {
        type: Sequelize.STRING(255),
        allowNull: false
      },
      event_type: {
        type: Sequelize.STRING(64),
        allowNull: false
      },
      timestamp: {
        type: Sequelize.DATE,
        allowNull: false
      },
      properties: {
        type: Sequelize.JSONB,
        allowNull: false,
        defaultValue: {}
      },
      created_at: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
      }
    })

    // Unique constraint for idempotency at persistence layer (tenant_id, event_id)
    await queryInterface.addConstraint('user_events', {
      fields: ['tenant_id', 'event_id'],
      type: 'unique',
      name: 'user_events_tenant_event_unique'
    })

    // Index for querying last N events per user per tenant
    await queryInterface.addIndex('user_events', ['tenant_id', 'user_id', 'timestamp'], {
      name: 'user_events_tenant_user_timestamp_idx'
    })
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('user_events')
  }
}

