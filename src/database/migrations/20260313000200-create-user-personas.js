'use strict'

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('user_personas', {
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
      computed_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
      },
      persona_json: {
        type: Sequelize.JSONB,
        allowNull: false
      },
      event_count: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      created_at: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
      }
    })

    // One current profile per (tenant_id, user_id)
    await queryInterface.addConstraint('user_personas', {
      fields: ['tenant_id', 'user_id'],
      type: 'unique',
      name: 'user_personas_tenant_user_unique'
    })
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('user_personas')
  }
}

