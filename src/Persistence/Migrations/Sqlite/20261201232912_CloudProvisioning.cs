using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.Sqlite
{
    /// <inheritdoc />
    public partial class CloudProvisioning : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "CloudConnectionId",
                table: "Resources",
                type: "TEXT",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "CloudOperations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ScopeHash = table.Column<string>(type: "TEXT", unicode: false, maxLength: 64, nullable: false),
                    Kind = table.Column<int>(type: "INTEGER", nullable: false),
                    Status = table.Column<int>(type: "INTEGER", nullable: false),
                    Target = table.Column<string>(type: "TEXT", unicode: false, maxLength: 320, nullable: false),
                    ActiveTarget = table.Column<string>(type: "TEXT", unicode: false, maxLength: 320, nullable: true),
                    Input = table.Column<string>(type: "TEXT", nullable: false),
                    Actor = table.Column<string>(type: "TEXT", maxLength: 254, nullable: false),
                    RequestedUtc = table.Column<DateTime>(type: "TEXT", nullable: false),
                    CompletedUtc = table.Column<DateTime>(type: "TEXT", nullable: true),
                    LeaseId = table.Column<Guid>(type: "TEXT", nullable: true),
                    LeaseUntilUtc = table.Column<DateTime>(type: "TEXT", nullable: true),
                    Plan = table.Column<string>(type: "TEXT", nullable: true),
                    Result = table.Column<string>(type: "TEXT", nullable: true),
                    Error = table.Column<string>(type: "TEXT", maxLength: 300, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CloudOperations", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CloudOperations_Organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "Organizations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CloudOperations_ActiveTarget",
                table: "CloudOperations",
                column: "ActiveTarget",
                unique: true,
                filter: "[ActiveTarget] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_CloudOperations_OrganizationId_Kind_RequestedUtc",
                table: "CloudOperations",
                columns: new[] { "OrganizationId", "Kind", "RequestedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_CloudOperations_Status_LeaseUntilUtc_RequestedUtc",
                table: "CloudOperations",
                columns: new[] { "Status", "LeaseUntilUtc", "RequestedUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CloudOperations");

            migrationBuilder.DropColumn(
                name: "CloudConnectionId",
                table: "Resources");
        }
    }
}
