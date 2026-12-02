using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.SqlServer
{
    /// <inheritdoc />
    public partial class MonitoringApprovalGeneration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ApprovedOwnerGeneration",
                table: "MonitoringExecutions",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ReapprovedUtc",
                table: "MonitoringExecutions",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "OwnerGeneration",
                table: "Memberships",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ApprovedOwnerGeneration",
                table: "MonitoringExecutions");

            migrationBuilder.DropColumn(
                name: "ReapprovedUtc",
                table: "MonitoringExecutions");

            migrationBuilder.DropColumn(
                name: "OwnerGeneration",
                table: "Memberships");
        }
    }
}
