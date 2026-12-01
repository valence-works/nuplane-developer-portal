using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.SqlServer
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
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "CloudOperations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ScopeHash = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    Kind = table.Column<int>(type: "int", nullable: false),
                    Status = table.Column<int>(type: "int", nullable: false),
                    Target = table.Column<string>(type: "varchar(320)", unicode: false, maxLength: 320, nullable: false),
                    ActiveTarget = table.Column<string>(type: "varchar(320)", unicode: false, maxLength: 320, nullable: true),
                    Input = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Actor = table.Column<string>(type: "nvarchar(254)", maxLength: 254, nullable: false),
                    RequestedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CompletedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LeaseId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LeaseUntilUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Plan = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Result = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Error = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true)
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
